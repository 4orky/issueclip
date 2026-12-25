# Contributing

Thanks for helping improve IssueClip.

## Local setup

```bash
git clone https://github.com/4orky/issueclip.git
cd issueclip
npm ci
```

Node.js 22.12 or newer is required.

## Checks

Run these before opening a pull request:

```bash
npm run typecheck
npm test
npm run build
npm run check:secrets
npm run test:e2e
```

`npm run test:e2e` drives the offline demo in headless Chrome, Chromium, or Edge. Set `CHROME_PATH` when the browser binary is not found automatically. The end-to-end test rewrites `docs/assets/demo-drawer.png` and `docs/assets/demo-trimmed.png`; commit updated screenshots only when the UI change is intentional.

## Pull requests

- Keep each pull request focused on one change.
- Add or update tests for behavior changes.
- Do not commit real credentials, tokens, cookies, or private issue content. Use fictional data in tests, the demo, and screenshots.
- Do not add network calls, analytics, or telemetry. IssueClip is local-only.
- Keep extension permissions minimal.
- Update `README.md`, `README.zh-CN.md`, and `CHANGELOG.md` when user-facing behavior changes. Do not describe planned features as implemented.

## Reporting issues

Please include the browser and version, the GitHub page type (Issue or Pull Request), and steps to reproduce. Remove secrets and private content from anything you paste.
