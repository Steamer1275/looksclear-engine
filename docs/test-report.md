# Test report

Commands below were run on Node.js v24.22.3 and npm 11.19.1. Local browser tests and README examples use loopback fixtures. The comparison summaries below report separate fetch-only and browser-mode comparisons.

## Verification

| Command | Result |
| --- | --- |
| `node node_modules/next/dist/bin/next typegen` | Passed |
| Root `npm run typecheck` | Passed |
| Root `npm run lint` | Passed |
| Root `npm test` | 25 files; 344 passed, 0 failed |
| Package `npm run typecheck` | Passed |
| Package `npm test` | 16 files; 243 passed, 0 failed; includes the Chromium proxy tests |
| Package `npm run build` | Passed |
| Package `npm run examples:typecheck` | Passed |
| Package `npm pack --dry-run` | Passed; 45 files, 332.3 kB compressed, 1.2 MB unpacked |
| `actionlint .github/workflows/*.yml` | Passed; no findings |
| `zizmor .github/workflows/*.yml` | Passed; no findings (9 audits suppressed; offline mode warning noted) |
| `npm run rules:docs` | Passed previously; generated documentation for 147 rule IDs. Rule definitions were unchanged for this documentation update. |
| Peer-free consumer install from the local tarball (`npm install --omit=optional --omit=peer`) | Passed; 26 packages added, 27 audited, 0 vulnerabilities |
| Consumer ESM import and README quickstart CLI commands | Passed against the loopback fixture |
| Consumer JSON loopback scan (`--allow-private --json`) | Passed; exit 0 |

The root test run emits a non-fatal Vite warning about `__dirname` in `vitest.config.mts`.

## Rule coverage

The generated manifest and `rules.md` report **116/116 testable rules with positive and negative tests (100.0%)**, or **116/147 rules overall (78.9%)**. No known rule bug remains; the offset-zero claim bug is fixed in the extracted engine.

The 31 offline-untestable rules are:

- **Browser-only behavior or interaction (11):** CKE-001, CKE-002, CKE-003, CKE-008, CKE-010, CKE-011, AI-002, AI-003, ACC-002, ACC-009, OPS-002.
- **Repository/GitHub integration (17):** MKT-006, UGC-003, SEC-030, SEC-031, SEC-032, SEC-033, SEC-034, SEC-035, SEC-036, SEC-037, SEC-038, SEC-039, SEC-042, SEC-043, SEC-044, SEC-045, SEC-046. These rules are gated on repository context that the standalone engine does not construct without the commercial integration.
- **Verified ownership/mode (3):** SEC-029, SEC-040, IP-005. They require confirmed ownership and verified-mode context.

Questionnaire rules and rules whose decisions can use injected DNS/TLS/OSV data are tested offline. External data retrieval itself remains outside offline coverage.

## Differential and performance

The fetch-only comparison between the previous scanner version and the extracted engine covered 7 golden and 53 regression sites. **6/7 golden sites and 50/53 regression sites were identical** to the baseline. One site was newly detected and blocked as a bot-challenge page, as intended. Three live-drift cases were each identical across both versions in 3/3 paired re-runs. **No difference was attributable to an unintended code change.** Per-site names, scores, and raw results are intentionally excluded from the public package.

A separate browser-mode comparison ran the 7-site golden set (Chromium, two repeats) on the previous scanner version and the extracted engine. **5/7 sites were identical on the first run.** The two differing sites were re-run in three back-to-back pairs and were **identical in 3/3 pairs**, so their first-run differences were live response drift. A third site was re-run in the same pairs and differed in 2/3 pairs only by one low-severity finding that also varies between repeats of the same version: an intermittent third-party ad-script JavaScript error (OPS-002, also reported by the proxied engine in one pair) and a full-load time just over the slow-page threshold (OPS-003). A direct instrumented homepage load through the proxy blocked **0 hosts** and made 304 and 307 requests, compared with 305 without the proxy. Both versions take a similar time per site; total scan time for 14 scans was 268 s before the proxy and 255 s with it.

The retained offline fixture benchmark reports medians of **711 ms** for the previous scanner version and **708 ms** for the extracted engine, with **3 requests** for each in all five runs.

## Known gaps

- The listed 31 rules require browser interaction, commercial repository context, or verified ownership.
- Browser-mode scans of live sites are not fully repeatable: third-party scripts, timing and consent banners vary between loads, on both old and new code.
- Synchronous infinite loops in custom plugins cannot be interrupted within the process; isolate untrusted plugins in a worker or child process.
- External DNS/TLS/OSV retrieval is intentionally not exercised by offline tests; injected-data decision logic is covered.
- The release snapshot contents and history audit are described in [public-audit.md](public-audit.md).
