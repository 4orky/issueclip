# Changelog

All notable changes to IssueClip are documented in this file.

## [0.1.1] - 2026-12-26

Privacy and export-boundary fixes from the independent review of `800800e`.

### Fixed

- Markdown and XML exports now redact every exported field through the same redactor, including titles, URLs, repository names, state, authors, timestamps, labels, comment metadata, file paths, and changed-file paths and patches. Redactions in those fields are included in the redaction summary.
- Database URI passwords are replaced at the captured password position, so the password is still removed when the username and password are identical.
- Bearer token detection is case-insensitive, so lowercase `bearer` is recognised.
- Redaction now runs before long-log collapsing and token-budget trimming, so multi-line secrets are recognised in full instead of being split first.
- XML output stays well-formed and parseable under any token budget. Over-budget XML is reduced structurally (comments, labels, and metadata fields) instead of slicing the serialized string. Single quotes are escaped as `&apos;`.

### Changed

- The drawer preview, the popup, and both READMEs now state that local-only processing does not make private-repository exports safe to share without review, that Issue and Pull Request content is untrusted external input for an AI tool, and that redaction is best-effort. Review the preview before pasting or sharing a clip.

### Added

- 21 regression tests with fictional data covering the export-field, database-password, Bearer, redaction-order, and XML well-formedness fixes.
- A separate headless Chrome end-to-end job in GitHub Actions CI.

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
