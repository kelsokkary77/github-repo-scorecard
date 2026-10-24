(function () {
  'use strict';

  const CARD_ID = 'github-repo-trust-score-card';
  const CACHE_KEY = '__gh_repo_scorecard_v3__';
  const CACHE_TTL_MS = 15 * 60 * 1000;
  const API = 'https://api.github.com';

  const IGNORED_OWNERS = [
    'explore', 'features', 'pulls', 'issues', 'login', 'settings', 'marketplace',
    'orgs', 'search', 'notifications', 'collections', 'sponsors', 'events',
    'topics', 'trending', 'new', 'codespaces'
  ];

  // Repos that copycats imitate most often. Used ONLY for the lookalike check.
  const FAMOUS = [
    ['microsoft', 'vscode'], ['microsoft', 'terminal'], ['microsoft', 'powertoys'],
    ['facebook', 'react'], ['vercel', 'next.js'], ['nodejs', 'node'],
    ['torvalds', 'linux'], ['python', 'cpython'], ['golang', 'go'],
    ['rust-lang', 'rust'], ['kubernetes', 'kubernetes'], ['docker', 'compose'],
    ['electron', 'electron'], ['homebrew', 'brew'], ['ohmyzsh', 'ohmyzsh'],
    ['axios', 'axios'], ['lodash', 'lodash'], ['expressjs', 'express'],
    ['vitejs', 'vite'], ['tailwindlabs', 'tailwindcss'], ['supabase', 'supabase'],
    ['openai', 'openai-python'], ['tensorflow', 'tensorflow'], ['pytorch', 'pytorch'],
    ['n8n-io', 'n8n'], ['bitcoin', 'bitcoin'], ['denoland', 'deno'], ['oven-sh', 'bun']
  ];

  // "Download and run this" lines that are the classic malware install trick.
  const PIPE_PATTERNS = [
    /curl\s+[^\n|]{0,140}\|\s*(?:sudo\s+)?(?:ba|z)?sh\b/i,
    /wget\s+[^\n|]{0,140}\|\s*(?:sudo\s+)?(?:ba|z)?sh\b/i,
    /(?:iwr|invoke-webrequest)[^\n|]{0,140}\|\s*(?:iex|invoke-expression)/i,
    /curl\s+[^\n]{0,140}-o\s+\S+\s*&&\s*(?:sudo\s+)?(?:ba)?sh\s+\S+/i
  ];

  function isRepoPage() {
    const parts = window.location.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return false;

    const owner = parts[0];
    const repo = parts[1];
    if (!owner || !repo) return false;

    if (IGNORED_OWNERS.indexOf(owner) !== -1) return false;
    if (owner === 'orgs' || repo === 'dashboard') return false;

    return { owner: owner, repo: repo };
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function daysSince(dateString) {
    if (!dateString) return 9999;
    const then = new Date(dateString).getTime();
    if (isNaN(then)) return 9999;
    return Math.max(0, Math.floor((Date.now() - then) / 86400000));
  }

  function normalize(name) {
    return String(name || '').toLowerCase().replace(/[.\-_\s]/g, '');
  }

  function editDistance(a, b) {
    a = String(a);
    b = String(b);
    const rows = a.length + 1;
    const cols = b.length + 1;
    let prev = new Array(cols);
    let curr = new Array(cols);
    for (let j = 0; j < cols; j++) prev[j] = j;

    for (let i = 1; i < rows; i++) {
      curr[0] = i;
      for (let j = 1; j < cols; j++) {
        const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      }
      const swap = prev;
      prev = curr;
      curr = swap;
    }
    return prev[cols - 1];
  }

  function closeEnough(a, b) {
    const limit = Math.min(a.length, b.length) <= 5 ? 1 : 2;
    return a !== b && editDistance(a, b) <= limit;
  }

  // Returns "owner/name" of the famous repo this one imitates, or null.
  function findLookalike(owner, repo) {
    const o = normalize(owner);
    const r = normalize(repo);

    for (let i = 0; i < FAMOUS.length; i++) {
      const fo = normalize(FAMOUS[i][0]);
      const fr = normalize(FAMOUS[i][1]);

      if (o === fo && r === fr) return null; // the real repo

      const sameOwner = o === fo;
      const sameRepo = r === fr;

      if ((sameOwner && closeEnough(r, fr)) ||
          (sameRepo && closeEnough(o, fo)) ||
          (closeEnough(o, fo) && closeEnough(r, fr))) {
        return FAMOUS[i][0] + '/' + FAMOUS[i][1];
      }
    }
    return null;
  }

  function scanReadme(text) {
    const found = [];
    for (let i = 0; i < PIPE_PATTERNS.length; i++) {
      if (PIPE_PATTERNS[i].test(text)) {
        found.push('README pipes a download straight into a shell');
        break;
      }
    }
    return found;
  }

  const POINTS_AVAILABLE = 9;

  function evaluate(repo, extra) {
    const checks = [];
    const deductions = [];
    const notes = [];
    const owner = repo.owner || {};
    const pushedDays = daysSince(repo.pushed_at);
    const createdDays = daysSince(repo.created_at);
    const stars = repo.stargazers_count || 0;
    let points = 0;

    function record(label, earned, max) {
      points += earned;
      checks.push({ label: label, points: earned, max: max });
    }

    const licenseId = repo.license && repo.license.spdx_id;

    record(licenseId ? 'License: ' + licenseId : 'No license',
      licenseId ? 2 : 0, 2);

    record(owner.type === 'Organization' ? 'Owned by an organization'
        : owner.type === 'User' ? 'Owned by a personal account'
        : 'Unknown account type',
      owner.type === 'Organization' ? 1 : 0, 1);

    record(pushedDays <= 90 ? 'Code pushed ' + pushedDays + ' days ago'
        : pushedDays <= 365 ? 'Last push ' + pushedDays + ' days ago'
        : 'No pushes for ' + pushedDays + ' days',
      pushedDays <= 90 ? 2 : pushedDays <= 365 ? 1 : 0, 2);

    record(createdDays >= 365 ? 'Repo is over a year old'
        : 'Repo is only ' + createdDays + ' days old',
      createdDays >= 365 ? 1 : 0, 1);

    record(extra.hasRelease ? 'Has published releases' : 'No published releases',
      extra.hasRelease ? 1 : 0, 1);

    record(repo.has_issues ? 'Issue tracker enabled' : 'Issue tracker disabled',
      repo.has_issues ? 1 : 0, 1);

    record(stars >= 500 ? 'Popular: ' + stars + ' stars' : stars + ' stars, under the 500 mark',
      stars >= 500 ? 1 : 0, 1);

    let score = Math.round(4 + 5 * (points / POINTS_AVAILABLE));
    const earnedScore = score;
    let danger = false;

    function deduct(label, cost) {
      score -= cost;
      danger = true;
      deductions.push({ label: label, cost: cost });
    }

    if (pushedDays > 365) deduct('No code pushed for over a year', 2);
    if (createdDays < 30) deduct('Created less than a month ago', 3);
    if (extra.lookalike) deduct('Name imitates ' + extra.lookalike, 4);
    if (extra.readmeRisk && extra.readmeRisk.length) {
      extra.readmeRisk.forEach(function (r) { deduct(r, 2); });
    }
    if (repo.fork) deduct('Fork, not the original project', 1);

    if (danger) score = Math.min(score, 7);

    if (!licenseId) {
      score = Math.min(score, 7);
      notes.push('No license, so it is never rated above 7');
    }

    if (repo.archived) {
      score = Math.min(score, 3);
      notes.push('Archived, no longer maintained: capped at 3');
    }

    if (repo.disabled) {
      score = 0;
      notes.push('Repository disabled: score forced to 0');
    }

    score = Math.max(0, Math.min(9, score));

    let verdict;
    if (extra.lookalike) {
      verdict = { text: 'Looks like a copycat', color: '#cf222e' };
    } else if (danger || !licenseId) {
      verdict = score >= 5
        ? { text: 'Use with caution', color: '#9a6700' }
        : { text: 'High risk, avoid', color: '#cf222e' };
    } else if (score >= 8) {
      verdict = { text: 'Likely trustworthy', color: '#1a7f37' };
    } else if (score >= 5) {
      verdict = { text: 'Use with caution', color: '#9a6700' };
    } else {
      verdict = { text: 'High risk, avoid', color: '#cf222e' };
    }

    return {
      score: score,
      earnedScore: earnedScore,
      points: points,
      checks: checks,
      deductions: deductions,
      notes: notes,
      verdict: verdict,
      danger: danger,
      hasLicense: Boolean(licenseId),
      pushedDays: pushedDays,
      copycat: Boolean(extra.lookalike)
    };
  }

  // ---------- cache (localStorage on github.com, no extra permission) ----------

  function cacheGet(key) {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const all = JSON.parse(raw);
      const hit = all[key];
      if (!hit || Date.now() - hit.t > CACHE_TTL_MS) return null;
      return hit.v;
    } catch (err) {
      return null;
    }
  }

  function cacheSet(key, value) {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      const all = raw ? JSON.parse(raw) : {};
      all[key] = { t: Date.now(), v: value };
      const keys = Object.keys(all);
      if (keys.length > 60) {
        keys.slice(0, keys.length - 60).forEach(function (k) { delete all[k]; });
      }
      localStorage.setItem(CACHE_KEY, JSON.stringify(all));
    } catch (err) {
      /* storage full or blocked: the card still works */
    }
  }

  // ---------- network ----------

  function timeoutSignal(ms) {
    try {
      return AbortSignal.timeout(ms);
    } catch (err) {
      return undefined;
    }
  }

  async function ghJson(path) {
    const init = {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'GitHub-Repo-Trust-Score'
      }
    };
    const signal = timeoutSignal(12000);
    if (signal) init.signal = signal;

    const res = await fetch(API + path, init);

    if (res.status === 403 || res.status === 429) {
      const limited = new Error('GitHub API limit reached');
      limited.rateLimited = true;
      throw limited;
    }
    if (!res.ok) {
      const failed = new Error('GitHub API error ' + res.status);
      failed.status = res.status;
      throw failed;
    }
    return res.json();
  }

  async function hasReleases(owner, repo) {
    try {
      const list = await ghJson('/repos/' + owner + '/' + repo + '/releases?per_page=1');
      return Array.isArray(list) && list.length > 0;
    } catch (err) {
      return false;
    }
  }

  async function readmeRisk(owner, repo) {
    try {
      const init = {
        headers: {
          Accept: 'application/vnd.github.raw',
          'User-Agent': 'GitHub-Repo-Trust-Score'
        }
      };
      const signal = timeoutSignal(12000);
      if (signal) init.signal = signal;

      const res = await fetch(API + '/repos/' + owner + '/' + repo + '/readme', init);
      if (!res.ok) return [];
      const text = String(await res.text()).slice(0, 20000);
      return scanReadme(text);
    } catch (err) {
      return [];
    }
  }

  // ---------- rendering ----------

  function removeCard() {
    const existing = document.getElementById(CARD_ID);
    if (existing) existing.remove();
  }

  function cardShell(inner) {
    const card = document.createElement('div');
    card.id = CARD_ID;
    card.style.cssText = [
      'position: relative',
      'margin: 0 0 16px',
      'padding: 16px 18px',
      'border: 1px solid var(--borderColor-default, #d0d7de)',
      'border-radius: 12px',
      'background: var(--bgColor-default, #ffffff)',
      'color: var(--fgColor-default, #1f2328)',
      'max-width: 620px',
      'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      'box-shadow: 0 1px 3px rgba(0,0,0,0.08)'
    ].join(';');
    card.innerHTML = inner;
    return card;
  }

  function placeCard(card) {
    const contentTarget =
      document.querySelector('div[data-testid="repo-content-pjax-container"]') ||
      document.querySelector('main');
    const headerTarget =
      document.getElementById('repository-container-header') ||
      document.querySelector('[data-testid="repository-container-header"]');

    if (contentTarget) {
      contentTarget.insertAdjacentElement('afterbegin', card);
    } else if (headerTarget && headerTarget.parentElement) {
      headerTarget.insertAdjacentElement('afterend', card);
    } else {
      document.body.insertAdjacentElement('afterbegin', card);
    }
  }

  function checkRow(check) {
    const earned = check.points > 0;
    return '<div style="display:flex;justify-content:space-between;gap:12px;padding:3px 0;font-size:13px;">' +
      '<span><span style="color:' + (earned ? '#1a7f37' : '#8c959f') + ';font-weight:700;">' +
        (earned ? '&#10003;' : '&#10007;') + '</span> ' +
        escapeHtml(check.label) + '</span>' +
      '<span style="white-space:nowrap;color:' + (earned ? '#1a7f37' : 'var(--fgColor-muted,#656d76)') + ';">' +
        escapeHtml(String(check.points)) + '/' + escapeHtml(String(check.max)) + '</span>' +
    '</div>';
  }

  function deductionRow(item) {
    return '<div style="display:flex;justify-content:space-between;gap:12px;padding:3px 0;font-size:13px;">' +
      '<span><span style="color:#cf222e;font-weight:700;">&#8722;</span> ' + escapeHtml(item.label) + '</span>' +
      '<span style="white-space:nowrap;color:#cf222e;font-weight:600;">&#8722;' + escapeHtml(String(item.cost)) + '</span>' +
    '</div>';
  }

  function noteRow(text) {
    return '<div style="padding:3px 0;font-size:13px;color:var(--fgColor-muted,#656d76);">' +
      '&#9679; ' + escapeHtml(text) + '</div>';
  }

  function section(title, rows) {
    if (!rows.length) return '';
    return '<div style="margin-top:12px;">' +
      '<div style="font-size:11px;font-weight:600;color:var(--fgColor-muted,#656d76);text-transform:uppercase;letter-spacing:0.06em;">' +
        escapeHtml(title) +
      '</div>' +
      '<div style="margin-top:4px;">' + rows.join('') + '</div>' +
    '</div>';
  }

  function chip(text) {
    return '<span style="background:var(--bgColor-muted,#f6f8fa);border:1px solid var(--borderColor-muted,#d8dee4);' +
      'border-radius:999px;padding:4px 9px;font-size:12px;color:var(--fgColor-muted,#656d76);">' +
      escapeHtml(text) + '</span>';
  }

  function renderCard(result, repo) {
    removeCard();

    const verdict = result.verdict || { text: '', color: '#656d76' };
    const license = repo.license && repo.license.spdx_id ? repo.license.spdx_id : 'No license';

    const inner =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">' +
        '<div>' +
          '<div style="font-size:11px;color:var(--fgColor-muted,#656d76);letter-spacing:0.08em;text-transform:uppercase;">Repo Trust Score</div>' +
          '<div style="font-size:26px;font-weight:700;margin-top:4px;">' + escapeHtml(String(result.score)) + '/10</div>' +
        '</div>' +
        '<div style="background:' + verdict.color + ';color:#fff;border-radius:999px;font-size:12px;font-weight:700;padding:6px 10px;white-space:nowrap;">' +
          escapeHtml(verdict.text) +
        '</div>' +
      '</div>' +
      '<div style="margin-top:8px;font-size:13px;color:var(--fgColor-muted,#656d76);">' + escapeHtml(repo.full_name || '') + '</div>' +
      '<div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:8px;">' +
        chip('Stars ' + (repo.stargazers_count || 0)) +
        chip('Forks ' + (repo.forks_count || 0)) +
        chip('Open issues ' + (repo.open_issues_count || 0)) +
        chip(license) +
      '</div>' +
      '<div style="margin-top:12px;font-size:13px;">Earned <b>' + escapeHtml(String(result.points)) + ' of 9</b> points' +
        (result.deductions.length ? ', with deductions below' : '') + '</div>' +
      section('Why this score', result.checks.map(checkRow)) +
      section('Point deductions', result.deductions.map(deductionRow)) +
      section('Rules applied', result.notes.map(noteRow)) +
      '<div style="margin-top:12px;color:var(--fgColor-muted,#656d76);font-size:12px;">' +
        'Last push ' + escapeHtml(String(result.pushedDays)) + ' days ago &middot; 9/10 is the maximum &middot; not a security audit' +
      '</div>';

    placeCard(cardShell(inner));
  }

  function renderNotice(message) {
    removeCard();
    const inner =
      '<div style="font-size:11px;color:var(--fgColor-muted,#656d76);letter-spacing:0.08em;text-transform:uppercase;">Repo Trust Score</div>' +
      '<div style="margin-top:6px;font-size:13px;">' + escapeHtml(message) + '</div>';
    placeCard(cardShell(inner));
  }

  // ---------- main ----------

  async function loadScore() {
    const info = isRepoPage();
    if (!info) return;

    removeCard();

    const key = info.owner + '/' + info.repo;
    const cached = cacheGet(key);
    if (cached) {
      renderCard(cached.result, cached.repo);
      return;
    }

    try {
      const repo = await ghJson('/repos/' + key);

      const lookalike = findLookalike(info.owner, info.repo);
      const releaseCheck = await hasReleases(info.owner, info.repo);
      const readmeFlags = await readmeRisk(info.owner, info.repo);

      const result = evaluate(repo, {
        hasRelease: releaseCheck,
        readmeRisk: readmeFlags,
        lookalike: lookalike
      });

      cacheSet(key, { result: result, repo: repo });
      renderCard(result, repo);
    } catch (err) {
      if (err && err.rateLimited) {
        renderNotice('GitHub API limit reached (60 lookups per hour). The card comes back in about an hour.');
      } else {
        console.log('GitHub Repo Trust Score failed:', err);
      }
    }
  }

  let runTimer = null;
  function scheduleLoad(delay) {
    clearTimeout(runTimer);
    runTimer = setTimeout(loadScore, delay === undefined ? 1200 : delay);
  }

  scheduleLoad();

  // GitHub swaps between repos without a full page reload, so the content
  // script never re-runs on its own. Watch those navigations and re-score.
  let lastUrl = location.href;
  ['turbo:load', 'pjax:end', 'soft-nav:end'].forEach(function (evt) {
    document.addEventListener(evt, function () {
      lastUrl = location.href;
      scheduleLoad(600);
    });
  });
  setInterval(function () {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      scheduleLoad(1000);
    }
  }, 700);
})();
