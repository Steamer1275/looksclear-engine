# Test report

Release verification for 0.1.0, run on 2026-12-07 with Node.js v24.14.0 and npm 11.9.0 on Windows. Tests use loopback fixtures and do not intentionally access the public internet; `npm run test:package` installs runtime dependencies from the npm registry. CI repeats these checks on Node.js 22 and 24 on Linux.

## Verification

| Command | Result |
| --- | --- |
| `npm ci` (clean install) | Passed |
| `npm run typecheck` | Passed |
| `npm run lint` | Passed |
| `npm test` | Passed: 17 files, 264 tests passed, 0 failed, 0 skipped; includes the Chromium proxy tests and the security regression suite |
| `npm run build` | Passed |
| `npm run examples:typecheck` | Passed |
| `npm run docs:rules` (regenerated docs byte-identical to the working tree) | Passed |
| `npm pack --dry-run` | Passed: 45 files, 182.6 kB packed, 631.2 kB unpacked |
| `npm run test:package` | Passed: 17 of 17 checks passed |
| `npm audit --omit=dev --audit-level=high` | Passed: 0 vulnerabilities |
| `npm audit signatures` | Passed: 76 verified registry signatures, 30 verified attestations |
| Same suite with TypeScript 7.0.2 (typecheck, lint, build, examples, tests) | Passed: 17 files, 264 tests |

`npm run test:package` checks that the tarball contains the runtime entry, types, CLI, licence and docs and nothing else; that it installs into an empty project; that an ESM import exposes all documented runtime exports and the `package.json` subpath; that private targets are refused and verified mode is refused without `ownershipVerified`; that a scan of a local page completes; that a NodeNext TypeScript consumer compiles against the shipped declarations; and that the CLI's `--version`, `--help`, usage errors (exit 2), blocked private target (exit 3), `--json` output and `--fail-under` (exit 1) behave as documented.

## Rule coverage

The generated manifest and `rules.md` report **116/116 testable rules with positive and negative tests (100.0%)**, or **116/147 rules overall (78.9%)**.

The 31 offline-untestable rules are:

- **Browser-only behavior or interaction (11):** CKE-001, CKE-002, CKE-003, CKE-008, CKE-010, CKE-011, AI-002, AI-003, ACC-002, ACC-009, OPS-002.
- **Repository/GitHub integration (17):** MKT-006, UGC-003, SEC-030, SEC-031, SEC-032, SEC-033, SEC-034, SEC-035, SEC-036, SEC-037, SEC-038, SEC-039, SEC-042, SEC-043, SEC-044, SEC-045, SEC-046. These rules are gated on repository context that the standalone engine does not construct, and their detectors are not part of this package.
- **Verified mode (2):** SEC-029, SEC-040. They need a verified-mode scan with `ownershipVerified: true`.
- **No built-in detector (1):** IP-005 is defined but has no detector in this package, so it never runs.

A test asserts that exactly these 18 rules (17 repository rules and IP-005) lack a built-in detector.

Questionnaire rules and rules whose decisions can use injected DNS/TLS/OSV data are tested offline. External data retrieval itself remains outside offline coverage.

## Extraction comparison (historical)

These results come from the extraction of the engine from the hosted service's scanner, before this repository existed. They used private site lists and the previous scanner build, so they cannot be reproduced from this repository; they are kept for context.

The fetch-only comparison between the previous scanner version and the extracted engine covered 7 golden and 53 regression sites. **6/7 golden sites and 50/53 regression sites were identical** to the baseline. One site was newly detected and blocked as a bot-challenge page, as intended. Three live-drift cases were each identical across both versions in 3/3 paired re-runs. **No difference was attributable to an unintended code change.** Per-site names, scores, and raw results are intentionally excluded from the public package.

A separate browser-mode comparison ran the 7-site golden set (Chromium, two repeats) on the previous scanner version and the extracted engine. **5/7 sites were identical on the first run.** The two differing sites were re-run in three back-to-back pairs and were **identical in 3/3 pairs**, so their first-run differences were live response drift. A third site was re-run in the same pairs and differed in 2/3 pairs only by one low-severity finding that also varies between repeats of the same version: an intermittent third-party ad-script JavaScript error (OPS-002, also reported by the proxied engine in one pair) and a full-load time just over the slow-page threshold (OPS-003). A direct instrumented homepage load through the proxy blocked **0 hosts** and made 304 and 307 requests, compared with 305 without the proxy. Both versions take a similar time per site; total scan time for 14 scans was 268 s before the proxy and 255 s with it.

The retained offline fixture benchmark reports medians of **711 ms** for the previous scanner version and **708 ms** for the extracted engine, with **3 requests** for each in all five runs.

## Known gaps

- The 31 rules listed above cannot be tested offline; 18 of them have no built-in detector in this package.
- The optional axe-core integration is not exercised by the test suite.
- Browser-mode scans of live sites are not fully repeatable: third-party scripts, timing and consent banners vary between loads.
- Synchronous infinite loops in custom plugins cannot be interrupted within the process; isolate untrusted plugins in a worker or child process.
- External DNS/TLS/OSV retrieval is intentionally not exercised by offline tests; injected-data decision logic is covered.
- The release snapshot contents and history audit are described in [public-audit.md](public-audit.md).
