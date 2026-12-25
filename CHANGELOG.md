# Changelog

All notable changes to IssueClip are documented in this file.

## [0.1.0] - 2026-12-26

Initial release.

### Added

- Manifest V3 extension for Chrome and Edge that clips GitHub Issues and Pull Requests into AI context.
- Shadow DOM drawer with comment picking, bot filtering, long CI log collapsing, local secret redaction, token budget presets (unlimited, 4k, 8k, 16k, 32k), and Markdown or XML copy and download.
- Popup for default format, token budget, and clipping toggles, stored in `chrome.storage.local`.
- Offline demo playground with fictional Issue and Pull Request data.
- Unit tests, a headless browser end-to-end test, secret scan, and GitHub Actions CI.
- English and Simplified Chinese documentation.

### Fixed

- Extraction on the current React GitHub Issue view, which previously missed the author, labels, and comments.
- Pull Request titles that previously included branch and merge status text from the sticky header.
- Empty entries from collapsed review threads, missing review timestamps, and display names shown instead of logins.

- CI and the documented Node.js requirement now use Node.js 22 and 24. Vitest 5 and jsdom 31 do not run on Node.js 20, which made the Node.js 20 CI jobs fail.
