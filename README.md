# IssueClip

**English** · [简体中文](README.zh-CN.md)

Clip a GitHub Issue or Pull Request into AI context that is cleaned up, secret-redacted, and kept within a token budget. IssueClip is a local-first Chrome / Edge (Manifest V3) extension. Everything runs in the browser tab: no backend, no account, no telemetry, and no external network requests.

![IssueClip drawer on the offline demo, light theme](docs/assets/demo-drawer.png)

![IssueClip drawer with a 4k token budget, dark theme](docs/assets/demo-trimmed.png)

Both screenshots come from the built-in offline demo playground. The repository, people, logs, and credentials shown there are fictional.

## Why

Pasting a whole issue thread into an AI chat often brings along bot noise, very long CI logs, and sometimes secrets that someone pasted into a comment. IssueClip lets you review the thread, drop what you do not need, redact common secret formats, and copy Markdown or XML that fits a chosen token budget.

## Quick start

IssueClip is not published to the Chrome Web Store or Edge Add-ons. Load the built extension from this repository:

```bash
git clone https://github.com/4orky/issueclip.git
cd issueclip
npm ci
npm run build
```

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the `dist/` folder.
4. Open a GitHub Issue or Pull Request, for example `https://github.com/<owner>/<repo>/issues/<number>`.
5. Click the **IssueClip** button at the top right of the page, adjust the clip, then **Copy** or download it.

Requirements: Node.js 22.12 or newer to build and test. The extension itself has no runtime dependencies.

## Offline demo

You can try the drawer without installing the extension or signing in to GitHub:

```bash
npm ci
npm run build
npx vite preview
```

Then open the preview URL followed by `/demo/index.html` (for example `http://localhost:4173/demo/index.html`). After loading the extension, **打开离线 Demo** in the popup opens the same page. Opening `dist/demo/index.html` as a `file://` URL does not work, because the browser blocks the demo's module scripts.

The demo is a fictional Issue `#418` and Pull Request `#422` in `acme-lab/edge-cache`. Switch between Issue and PR mode, and between light and dark theme, from the demo toolbar.

## Features

### Implemented (v0.1.1)

- Side drawer injected in an open Shadow DOM on GitHub Issue and Pull Request pages, so page styles and extension styles stay separate. The drawer follows GitHub light/dark appearance.
- Works with the current React Issue view and the Pull Request conversation view, including client-side navigation between GitHub pages.
- Comment picker: keep or drop individual comments, **全选** (select all), and **仅核心** (drop bot comments and short acknowledgements such as "thanks" or "LGTM").
- Bot filtering for `[bot]` accounts, GitHub App authors, a "Bot" badge, and a list of well-known automation accounts.
- Long CI log collapsing that keeps the beginning, the end, and error lines, and marks how many lines were collapsed.
- Local secret redaction with stable placeholders such as `[REDACTED_GITHUB_TOKEN_1]`. Detected formats include GitHub tokens, OpenAI-style and Anthropic keys, Google API keys, xAI keys, AWS access key IDs, Slack tokens, JWTs, bearer tokens, passwords in database URLs, `.env` assignments, and PEM private keys. A breakdown lists what was redacted. Redaction can be turned off.
- Token budget presets: unlimited, 4k, 8k, 16k, and 32k. When the clip is over budget, middle comments are omitted first and the omission is marked. Token counts are a local heuristic estimate, not a model tokenizer.
- Markdown and XML output, with copy to the clipboard and download as `.md` or `.xml`.
- Optional metadata (URL, repository, state, author, labels) and, for pull requests, a changed-file summary when that file list is present on the page.
- Extension popup for default format, default token budget, and the toggles above. Preferences are stored in `chrome.storage.local`.
- Offline demo playground with fictional data.

The drawer and popup interface is currently in Simplified Chinese.

### Planned / Roadmap

These are not implemented in v0.1.1:

- English UI for the drawer and popup.
- Firefox support.
- Chrome Web Store / Edge Add-ons listings.
- Including inline review comments from collapsed pull request review threads (collapsed threads are loaded by GitHub only when expanded, and hidden comments are skipped).
- Custom redaction rules.
- Importing diffs themselves, beyond the changed-file summary.

## Privacy

- 100% local, in the browser. IssueClip does not call GitHub APIs or any other server.
- No backend, no analytics, no telemetry.
- The extension reads the Issue or Pull Request already rendered in the current tab. It does not request extra GitHub permissions beyond `https://github.com/*`, and it does not use a GitHub token.
- Preferences are saved locally with `chrome.storage.local`. Clipped text is written to the clipboard or downloaded only when you click copy or download.
- Demo data and screenshots use fictional credentials assembled for the demo. Do not treat them as real secrets.

- Local-only processing does not mean exported context from a private repository is safe to share externally without review.
- Issue and pull request content is untrusted external input for an AI tool. Redaction is best-effort pattern matching. Always review the preview before pasting a clip into an AI tool or sharing it.

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Save popup preferences locally. |
| `clipboardWrite` | Copy the clipped context. |
| `activeTab` | Let the popup see whether the current tab is a GitHub Issue or Pull Request. |
| `https://github.com/*` | Run the content script on GitHub. The IssueClip button appears only on Issue and Pull Request pages. |

## Development

```bash
npm ci
npm run typecheck     # TypeScript
npm test              # unit tests (Vitest)
npm run build         # extension + demo into dist/
npm run check:secrets # scan tracked files for committed credentials
npm run test:e2e      # headless Chrome/Chromium end-to-end test of the demo
```

`npm run test:e2e` needs a local Chrome, Chromium, or Edge. Set `CHROME_PATH` if the browser is not in a standard location. It also refreshes the screenshots in `docs/assets/`.

## License

[MIT](LICENSE) © 2026 Guangde Wu (4orky)
