(function () {
  'use strict';

  function isRepoPage() {
    const path = window.location.pathname;
    const parts = path.split('/').filter(Boolean);

    if (parts.length < 2) return false;

    const owner = parts[0];
    const repo = parts[1];

    if (!owner || !repo) return false;

    const ignored = [
      'explore',
      'features',
      'pulls',
      'issues',
      'login',
      'settings',
      'marketplace',
      'orgs',
      'search',
      'notifications',
      'collections',
      'sponsors',
      'events',
      'topics'
    ];

    if (ignored.includes(owner)) return false;
    if (owner === 'orgs' || repo === 'dashboard') return false;

    return { owner, repo };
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
    const now = Date.now();
    const diffMs = now - then;
    return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
  }

  function scoreRepo(data) {
    let score = 0;
    const signals = [];

    if (data.owner && data.owner.type === 'Organization') {
      score += 2;
      signals.push('Recognized org owner');
    } else if (data.owner && data.owner.type === 'User') {
      score += 1;
      signals.push('User-owned repo');
    } else {
      signals.push('Unknown owner type');
    }

    if (data.license && data.license.spdx_id) {
      score += 2;
      signals.push('License present');
    } else {
      signals.push('No license');
    }

    const ageDays = daysSince(data.pushed_at);
    if (ageDays <= 90) {
      score += 2;
      signals.push('Recently updated');
    } else if (ageDays <= 365) {
      score += 1;
      signals.push('Occasionally updated');
    } else {
      signals.push('Stale / inactive');
    }

    if (data.stargazers_count >= 5000) {
      score += 2;
      signals.push('Very popular');
    } else if (data.stargazers_count >= 500) {
      score += 1;
      signals.push('Popular');
    } else if (data.stargazers_count >= 50) {
      score += 1;
      signals.push('Some adoption');
    } else {
      signals.push('Low visibility');
    }

    if (data.has_issues) {
      score += 1;
      signals.push('Issue tracker enabled');
    }

    if (data.archived) {
      score = Math.max(0, score - 3);
      signals.push('Archived');
    }

    if (data.disabled) {
      score = 0;
      signals.push('Disabled repo');
    }

    score = Math.max(0, Math.min(10, score));
    return { score, signals, ageDays };
  }

  function getVerdict(score) {
    if (score >= 8) return 'Likely trustworthy';
    if (score >= 5) return 'Use with caution';
    return 'High risk / avoid';
  }

  function renderCard(data) {
    const existing = document.getElementById('github-repo-trust-score-card');
    if (existing) existing.remove();

    const card = document.createElement('div');
    card.id = 'github-repo-trust-score-card';
    card.style.cssText = `
      position: relative;
      margin: 18px 0;
      padding: 16px 18px;
      border: 1px solid #30363d;
      border-radius: 12px;
      background: #0d1117;
      color: #c9d1d9;
      max-width: 500px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      box-shadow: 0 8px 24px rgba(0,0,0,0.2);
    `;

    const verdict = getVerdict(data.score);
    const badgeColor = data.score >= 8 ? '#238636' : data.score >= 5 ? '#d29922' : '#da3633';

    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
        <div>
          <div style="font-size:11px; color:#8b949e; letter-spacing:0.08em; text-transform:uppercase;">
            Repo Trust Score
          </div>
          <div style="font-size:26px; font-weight:700; margin-top:6px;">${data.score}/10</div>
        </div>
        <div style="
          background:${badgeColor};
          color:#fff;
          border-radius:999px;
          font-size:12px;
          font-weight:700;
          padding:6px 10px;
          white-space:nowrap;
        ">
          ${escapeHtml(verdict)}
        </div>
      </div>

      <div style="margin-top:10px; font-size:13px; color:#8b949e;">
        ${escapeHtml(data.fullName)}
      </div>

      <div style="margin-top:14px; display:flex; flex-wrap:wrap; gap:8px;">
        <span style="background:#161b22; border:1px solid #30363d; border-radius:999px; padding:5px 8px; font-size:12px;">⭐ ${data.stars}</span>
        <span style="background:#161b22; border:1px solid #30363d; border-radius:999px; padding:5px 8px; font-size:12px;">🍴 ${data.forks}</span>
        <span style="background:#161b22; border:1px solid #30363d; border-radius:999px; padding:5px 8px; font-size:12px;">⚠️ ${data.openIssues}</span>
        <span style="background:#161b22; border:1px solid #30363d; border-radius:999px; padding:5px 8px; font-size:12px;">📄 ${escapeHtml(data.license)}</span>
      </div>

      <div style="margin-top:14px;">
        <div style="font-size:13px; font-weight:600; margin-bottom:6px;">Signals</div>
        <ul style="margin:0; padding-left:18px; line-height:1.7; font-size:13px;">
          ${data.signals.map(item => `<li>${escapeHtml(item)}</li>`).join('')}
        </ul>
      </div>

      <div style="margin-top:12px; color:#8b949e; font-size:12px;">
        Last activity: ${data.ageDays} days ago
      </div>
    `;

    const target = document.querySelector('div[data-testid="repo-content-pjax-container"]');
    const insertTarget = target || document.querySelector('main');
    if (insertTarget) {
      insertTarget.insertAdjacentElement('beforeend', card);
    } else {
      document.body.appendChild(card);
    }
  }

  async function loadScore() {
    const repoInfo = isRepoPage();
    if (!repoInfo) return;

    const owner = repoInfo.owner;
    const repo = repoInfo.repo;

    try {
      const response = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'GitHub-Repo-Trust-Score'
        }
      });

      if (!response.ok) {
        throw new Error('GitHub API request failed');
      }

      const data = await response.json();
      const scored = scoreRepo(data);

      renderCard({
        score: scored.score,
        signals: scored.signals,
        ageDays: scored.ageDays,
        fullName: data.full_name,
        stars: data.stargazers_count,
        forks: data.forks_count,
        openIssues: data.open_issues_count,
        license: data.license && data.license.spdx_id ? data.license.spdx_id : 'No license'
      });
    } catch (err) {
      console.log('GitHub Repo Trust Score failed:', err);
    }
  }

  setTimeout(loadScore, 1200);
})();
