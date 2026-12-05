# Changelog

All notable changes are documented here using [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). This project follows semantic versioning.

## [0.1.0] - Unreleased

First public release of the LooksClear scanning engine as a standalone MIT-licensed package.

### Added
- `scanWebsite()` API and `looksclear` CLI for passive website risk scans covering privacy, cookies and consent, accessibility, consumer information, marketing claims, security headers and related checks (147 rules across UK, EU and US jurisdictions).
- Evidence-backed findings with severity, confidence (proven, likely, needs review) and plain-language explanations, plus a 0–100 risk score.
- Plugin API (`defineRule`, `defineDetector`, `extraRules`, `extraDetectors`) with collision checks and per-rule timeouts.
- Optional integrations: Playwright browser checks, axe-core accessibility checks and an AI privacy-policy reader (bring your own Anthropic key). All are optional peer dependencies and off by default.
- CLI thresholds for CI (`--fail-under`, `--fail-on`) with documented exit codes.
- Rule coverage manifest: every offline-testable rule (116 of 147) has positive and negative tests.

### Security
- SSRF protection for all fetches: private, loopback, link-local, metadata, IPv4-mapped/compatible IPv6, NAT64, 6to4, Teredo and non-canonical IPv4 forms are blocked; every redirect is revalidated; DNS answers are checked at connect time.
- Browser mode routes Chromium's HTTP, HTTPS and WebSocket traffic through a guarded proxy so redirects, subresources and DNS rebinding cannot reach private networks.
- Overall scan timeout (default 120 s), per-request timeout (12 s), body-size, redirect and request-count limits. A timed-out scan fails rather than returning a partial score.

### Known limitations
- 31 rules need a browser, repository integration or verified ownership and cannot be tested offline.
- Fetch-only scans cannot see behaviour that requires JavaScript or user interaction; such checks are reported as not run.
- Plugins run in-process and must be trusted; see SECURITY.md.
