# Architecture

`scanWebsite` validates the target, creates an abort signal, and calls `runScan`. The scan checks robots policy, fetches the homepage, classifies links, follows a bounded set of pages, parses responses, identifies site signals, evaluates rules, ranks findings, and returns `ScanResult`.

Bot-protection responses are treated as blocked, not as the target site. For non-200 responses, the engine retains its status, header, title, and vendor-marker checks. A 200 response is treated as a challenge only when the body is under 16 KiB, contains a strong vendor marker (`_Incapsula_Resource`, `cf-chl-`, `cf_chl_opt`, `captcha-delivery.com`, `px-captcha`, or an Akamai/`errors.edgesuite.net` block marker), and contains under 300 visible characters after scripts and markup are stripped. A `challenge-platform` script alone is not enough for a 200 response.

Key modules: `engine/net.ts` guards requests; `engine/robots.ts` parses robots rules; `engine/page.ts` parses HTML and links; `engine/index.ts` orchestrates; `detectors/` implements checks; `rules/` defines stable IDs and legal references; `engine/confidence.ts` and `engine/score.ts` assign labels and scores.

Each rule references a named detector. The engine filters rules by jurisdiction, pack, method, and site signals, then calls the detector with `ScanContext` and the rule. Findings preserve the rule ID and evidence.

Confidence is `proven` for direct observations, `likely` for page/policy analysis, and `needs_review` when business context or weak evidence matters. Fetch-only mode does not run browser-only checks and downgrades some absence-based checks.

## Browser network boundary

When private targets are disabled, `BrowserSession` starts an in-process proxy before launching Chromium. HTTP absolute-form requests and HTTPS/WSS `CONNECT` requests are resolved by the proxy; any private answer or DNS failure is refused, and allowed connections use the vetted address directly. This covers redirects and subresources and disables Chromium's implicit loopback bypass. The Playwright route handler remains a defense-in-depth method and media filter. Blocked destinations are summarized in scan notes without changing the score.

The proxy does not cover non-HTTP schemes. WebRTC is restricted by Chromium's non-proxied-UDP flag, and browser vulnerabilities could bypass proxying; multi-tenant deployments should also enforce network-level egress restrictions. `allowPrivateTargets` opts out of these SSRF protections for trusted self-scans.

Scores are risk summaries, not compliance measures. Overall scoring compounds severity-weighted confidence, caps a high-confidence critical issue below 75 and a high issue below 90, and limits `needs_review` findings to low-severity weight. See the score and confidence modules for implementation details.
