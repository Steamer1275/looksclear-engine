# Changelog

All notable changes are documented here using [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). This project follows semantic versioning; while the version is `0.x`, a minor release may contain breaking changes.

## [Unreleased]

### Changed
- The CLI now says which threshold failed. Each failed `--fail-under` or `--fail-on` threshold is printed to stderr as a `Threshold failed:` line. For `--fail-on`, the line counts the matching findings, lists their rule IDs and says how many are `needs_review`. The exit code is unchanged, and `--json` output on stdout stays parseable.
- The CLI's text output now lists unconfirmed checks (`summary.unconfirmed`), with the reason each couldn't be confirmed. Before, these appeared only in `--json` output. They are still not scored.

## [0.1.0] - 2026-12-08

First public release of the LooksClear scanning engine as a standalone MIT-licensed package.

### Added
- `scanWebsite()` API and `looksclear` CLI for passive website risk scans covering privacy, cookies and consent, accessibility, consumer information, marketing claims, security headers and related checks.
- 147 rule definitions across UK, EU and US jurisdictions. 129 have built-in detectors; 17 repository-scan rules and IP-005 are included as definitions without detectors.
- Evidence-backed findings with severity, confidence (proven, likely, needs review) and plain-language explanations, plus a 0–100 risk score.
- Plugin API (`defineRule`, `defineDetector`, `extraRules`, `extraDetectors`) with collision checks and per-rule timeouts.
- Lower-level `runScan()` with an opt-in verified mode for services that have proved the requester controls the target. Verified mode requires `ownershipVerified: true`; see the API reference for every extra request it makes.
- Optional integrations: Playwright browser checks, axe-core accessibility checks and an AI privacy-policy reader (bring your own Anthropic key). All are optional peer dependencies and off by default.
- CLI thresholds for CI (`--fail-under`, `--fail-on`) with documented exit codes.
- `LOOKSCLEAR_BOT_INFO_URL` lets operators point the `LooksClearBot` user agent at their own scanning policy.
- Rule coverage manifest: every offline-testable rule (116 of 147) has positive and negative tests.
- Development scripts: `npm run lint` (strict compiler checks), `npm run test:package` (installs the packed tarball in a scratch project and exercises the API, types and CLI) and `npm run docs:rules`. CI runs all three, and checks that the generated rule docs are current.

### Security
- SSRF protection on every request to the target: private, loopback, link-local, metadata, IPv4-mapped/compatible IPv6, NAT64 (including local-use `64:ff9b:1::/48`), 6to4, Teredo and non-canonical IPv4 forms are blocked; every redirect is revalidated; DNS answers are checked at connect time.
- Browser mode routes Chromium's HTTP, HTTPS and WebSocket traffic through a guarded proxy so redirects, subresources and DNS rebinding cannot reach private networks.
- Overall scan timeout (default 120 s), per-request timeout (12 s), body-size, redirect and request-count limits. A timed-out scan fails rather than returning a partial score.
- `runScan` rejects verified mode without `ownershipVerified: true`, and rejects unknown modes, before making any request.

### Documentation
- README documents installing from npm or from a locally packed tarball, and lists the maintainer, security-reporting routes and roadmap.
- `SECURITY.md` links directly to GitHub private vulnerability reporting, which is enabled on the repository.

### Fixed (during release preparation)
- Only `192.0.0.0/24` and `192.0.2.0/24` are treated as special-purpose. Previously all of `192.0.0.0/16` was refused, which blocked ordinary public sites in that range.
- The Azure platform address `168.63.129.16` is now refused as a scan target.
- An empty DNS answer is reported as "not found" instead of throwing inside the connection hook.
- A TLS certificate with a malformed expiry date no longer crashes the Node process during the certificate check. The expiry is reported as unknown and the certificate problem is still reported.
- The build works with TypeScript 7, which no longer exports `typescript/bin/tsc`.
- The CLI no longer bundles a second copy of the engine or the whole `package.json`; the packed tarball shrank from about 332 kB to about 182 kB.
- The `looksclear` command now starts from a committed launcher, `bin/looksclear.js`, which loads the built `dist/cli.js`. npm checks `bin` paths before it runs the build, so publishing from a clean checkout used to warn "No bin file found at dist/cli.js". The old `./dist/cli.js` path also made npm report the entry as "invalid and removed" when it only stripped the `./`. `npm run test:package` now dry-runs a publish from a clean copy and fails on any bin warning, and checks that installing the tarball creates a working `looksclear` command.
- The user agent no longer reads the hosted website's `NEXT_PUBLIC_SITE_URL` variable or points at the hosted service's policy page by default.
- Documentation no longer states that the hosted LooksClear service uses this package. It was extracted from that service's scanner; the service still runs its own copy.

### Known limitations
- 31 rules cannot be tested offline: 11 need a browser, 17 need the repository integration (not included), 2 need verified mode, and IP-005 has no built-in detector.
- Fetch-only scans cannot see behaviour that requires JavaScript or user interaction; such checks are reported as not run.
- SEC-014 always sends detected front-end library names and versions to `api.osv.dev`; there is no option to disable it yet.
- Plugins run in-process and must be trusted; see SECURITY.md.
