# GitHub Repo Scorecard

A browser extension that adds a trust-score card to every GitHub repository page and **shows you exactly why the score is what it is**.

## How to install (Chrome / Edge / Brave)

1. Download or clone this repo somewhere permanent — the browser reads the files from that folder, so don't move or delete it.
2. Open `chrome://extensions` (or `edge://extensions`).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick this folder (the one containing `manifest.json`).
5. Open any repo page, e.g. https://github.com/microsoft/vscode — the card appears at the top of the repo content.

Updating: after you change a file, click the **reload** icon on `chrome://extensions`, then refresh the GitHub page.

## How to install (Safari)

Safari needs a wrapper app built in Xcode (`xcrun safari-web-extension-converter .`) plus a free Apple ID for signing, and the build expires every 7 days. Chrome is the quicker path.

## What the card shows

- **Score /10 and a verdict** — Likely trustworthy / Use with caution / High risk, avoid / Looks like a copycat.
- **Why this score** — every check with ✓ or ✗ and the points it earned, e.g. `✗ No published releases 0/1`.
- **Point deductions** — each problem with its cost, e.g. `− Created less than a month ago 3`.
- **Rules applied** — caps such as `Archived, no longer maintained: capped at 3`.

## How the score works

The score is transparent arithmetic: **4 base points + up to 5 for the checks below**, minus deductions.

| Check | Points |
|---|---|
| License declared | +2 |
| Code pushed in the last 3 months | +2 (+1 if within a year) |
| Owned by an organization | +1 |
| Repo over a year old | +1 |
| Published releases | +1 |
| Issues enabled | +1 |
| 500+ stars | +1 |

Deductions: name imitates a famous repo −4, repo under a month old −3, no pushes for over a year −2, README pipes a download into a shell −2, fork −1. Archived repos are capped at 3, disabled ones at 0.

**9/10 is the maximum on purpose** — nothing gets a perfect score from a heuristic.

Caveats: this is a legitimacy and maintenance signal, not a security audit. It never reads the code, never checks dependencies, and cannot tell you that the tarball you download was built from this repo. Stars equal adoption, not safety.

## Safety

The API calls run inside your browser as `credentials: 'omit'`, so the extension has no access to your GitHub account or cookies. Only GitHub's public API is contacted, and results are cached for 15 minutes (GitHub allows 60 anonymous requests per hour).

## Files

- `manifest.json` — Manifest V3, content script on `github.com/*`
- `content.js` — scoring, caching and the injected card
- `scorecard-tests.js` — Node test harness (fixtures, no browser needed): `node scorecard-tests.js`
