# GitHub Repo Scorecard (Safari Web Extension)

This repo contains a Safari Web Extension prototype that shows a simple trust score card when you visit a GitHub repository page.

What it does
- Detects when you are on a GitHub repo page
- Calls the public GitHub API
- Generates a quick score from 0 to 10
- Displays a simple UI card on the page

Files
- `manifest.json` – Safari extension manifest
- `content.js` – injected logic that computes the score and renders the UI

How to run in Safari
1. Open Xcode.
2. Create a new project using a Safari Web Extension / Safari App Extension.
3. Add the files from this repo to the extension target.
4. Build and run the project.
5. In Safari, enable the extension in Safari > Settings > Extensions.
6. Visit a GitHub repository page, such as `https://github.com/microsoft/vscode`.
7. The trust score card should appear.

Notes
- This is a heuristic score, not a security audit.
- It is useful for quick triage, not as definitive proof a repo is safe.
- You should still inspect the README, issues, activity, and code before running software from a repo.

Example score logic
- +2 if repo owner is an organization
- +2 if repo has a license
- +2 if recently updated
- +1 to +2 based on popularity
- +1 if issues are enabled
- minus points if archived or stale

This project is intended as a starting point for a browser extension you can customize further.
