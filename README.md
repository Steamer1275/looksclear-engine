# @looksclear/engine

Passive website risk assessment for privacy, accessibility, consumer information, and security.

[![CI](https://github.com/Steamer1275/looksclear-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/Steamer1275/looksclear-engine/actions/workflows/ci.yml)
[![MIT licence](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)
[![Node.js >=22.19](https://img.shields.io/badge/Node.js-%3E%3D22.19-339933.svg)](https://nodejs.org/)

## What it is / isn't

LooksClear Engine checks public website evidence and reports potential risks. It is an automated risk assessment, not legal advice, a penetration test, a certification, or a determination that a business complies with the law.

## Features

- `scanWebsite()` API and `looksclear` CLI. Both are passive: they read public pages and assets, and never log in or type into forms. With `--browser`, the only interaction is clicking cookie-banner buttons to test consent.
- 147 rule definitions across UK, EU, and US jurisdictions, with evidence, severity, confidence, and a 0–100 score. 129 have a built-in detector in this package; the other 18 (17 repository-scan rules and IP-005) are published as definitions only. 116 rules can be tested offline, and all 116 have positive and negative tests ([rule catalog](docs/rules.md)). How many rules a scan checks depends on jurisdictions, packs, site signals and mode.
- SSRF protection on every request to the target: private, loopback, link-local and metadata addresses are refused at connection time and on every redirect.
- Optional browser, accessibility, and AI policy integrations, all off by default.
- Extensible rule and detector plugins with per-rule timeouts.

## Project status

`0.1.0` is the first public release. The engine was extracted from the scanner behind the hosted LooksClear service, but it is new as a standalone package: expect API changes before 1.0, and see [versioning](docs/versioning.md) for what counts as breaking. Bug reports and false-positive reports are welcome.

## Install

Requires Node.js 22.19.0 or later.

```sh
npm install @looksclear/engine
```

The package is **ESM-only**. Use `.mjs` files or set `"type": "module"` in your `package.json`. From CommonJS, load it with `await import("@looksclear/engine")`. Optional integrations are off by default (see [Optional integrations](#optional-integrations)).

To scan a site you own without installing anything:

```sh
npx @looksclear/engine https://www.your-site.example
```

Always use the scoped name with `npx`. After `npm install @looksclear/engine`, the command is also available as `looksclear` (`npx looksclear …`). Without a local install, though, `npx looksclear` would look for a different, unscoped `looksclear` package on npm, and that package is not part of this project.

To build from source instead, pack the package and install the tarball in your own project:

```sh
git clone https://github.com/Steamer1275/looksclear-engine.git
cd looksclear-engine
npm ci
npm run build
npm pack            # writes looksclear-engine-0.1.0.tgz
```

```sh
npm install /path/to/looksclear-engine/looksclear-engine-0.1.0.tgz
```

## Quick start

This scans a small test page on your own machine, so it works offline and touches no one else's site. The steps work in bash, zsh, PowerShell and cmd.

1. Save this as `fixture.mjs` and run `node fixture.mjs` in one terminal:

   ```js
   import { createServer } from "node:http";

   const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Acme Candles</title>
   <meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main>
   <h1>Acme Candles</h1>
   <p>Hand-poured soy candles made in small batches. Every candle burns for at least forty hours
   and ships in recyclable packaging. We dispatch orders within two working days.</p>
   <p>Lavender candle - £20.00 <button>Add to basket</button></p>
   <form method="post" action="/subscribe"><label>Email <input type="email" name="email"></label>
   <label>Date of birth <input type="date" name="dob"></label><button>Subscribe</button></form>
   </main></body></html>`;

   createServer((req, res) => {
     const found = req.url === "/";
     res.writeHead(found ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
     res.end(found ? page : "Not found");
   }).listen(4319, "127.0.0.1", () => console.log("Test page running at http://127.0.0.1:4319 (Ctrl+C to stop)"));
   ```

2. In a project where the package is installed, save this as `scan.mjs` and run `node scan.mjs` in another terminal:

   ```js
   import { scanWebsite } from "@looksclear/engine";

   // allowPrivateTargets is only for scanning a server you started yourself. Leave it off for real sites.
   const result = await scanWebsite("http://127.0.0.1:4319", { allowPrivateTargets: true });

   console.log(`Score: ${result.score}/100 (higher is better)`);
   for (const issue of result.issues) {
     console.log(`${issue.severity.padEnd(8)} ${issue.ruleId.padEnd(8)} ${issue.title} [${issue.confidenceLabel}]`);
   }
   for (const note of result.summary.notes) console.log(`note: ${note}`);
   ```

You should see output like this (with `@looksclear/engine` 0.1.0):

```text
Score: 72/100 (higher is better)
critical PRV-001  No privacy policy found [likely]
high     CON-001  Business identity details are missing [likely]
medium   SEC-004  No Content Security Policy [proven]
medium   PRV-009  Signup or contact form has no privacy notice [likely]
medium   CON-019  Delivery times, costs or countries aren't stated [likely]
medium   CON-004  No terms of service found [needs_review]
low      SEC-006  No clickjacking protection [proven]
low      SEC-007  No Referrer-Policy header [proven]
low      SEC-008  No Permissions-Policy header [proven]
low      MKT-001  Newsletter signup has pre-ticked or unclear consent [likely]
low      PRV-008  Forms ask for more personal data than they seem to need [likely]
low      ACC-011  No accessibility statement [likely]
note: Browser checks were skipped for this scan; cookie timing was inferred from the page source.
note: SSL, HTTP redirect and email DNS checks were skipped because the target is a local address.
```

For a real scan, use a public site you own or have permission to assess, and leave `allowPrivateTargets` off. See [Reading results](#reading-results) for what the labels mean.

## CLI and exit codes

```sh
npx @looksclear/engine http://127.0.0.1:4319 --allow-private
npx @looksclear/engine http://127.0.0.1:4319 --allow-private --json --jurisdictions UK,EU --packs core,ecommerce
npx @looksclear/engine http://127.0.0.1:4319 --allow-private --fail-under 80 --fail-on high --timeout 120
```

Exit codes: `0` scan completed, `1` a configured threshold failed, `2` usage error, and `3` blocked or failed scan. Thresholds count every finding, including `needs_review` ones, and the CLI doesn't yet print which threshold failed, so read the score and findings above the failure. Fetch-only is the default; `--browser` and `--ai` opt in to optional integrations. The CLI always runs passive scans.

`--allow-private` (`allowPrivateTargets: true` in the API) turns off the private-address protection for the whole scan, redirects included. Use it only for a server you started yourself, never for URLs other people supply.

To gate a CI pipeline on a staging site you own, see [examples/ci-gate](examples/ci-gate).

## JSON output

The CLI's `--json` output includes the score, ranked findings, evidence, fixes and a run summary. This trimmed excerpt is from the quick-start test page above:

```json
{
  "url": "http://127.0.0.1:4319/",
  "score": 72,
  "issues": [
    {
      "ruleId": "PRV-001",
      "severity": "critical",
      "title": "No privacy policy found",
      "confidenceLabel": "likely",
      "evidence": [
        { "url": "http://127.0.0.1:4319/", "detail": "No privacy policy link found on 1 pages scanned." }
      ],
      "fix": {
        "summary": "Publish a privacy policy written for your product and link it in the footer of every page."
      }
    },
    {
      "ruleId": "SEC-004",
      "severity": "medium",
      "title": "No Content Security Policy",
      "confidenceLabel": "proven",
      "evidence": [
        { "url": "http://127.0.0.1:4319/", "detail": "Response has no content-security-policy header." }
      ],
      "fix": { "summary": "Send the content-security-policy header on every response." }
    }
  ],
  "summary": {
    "counts": { "critical": 1, "high": 1, "medium": 4, "low": 6 },
    "rulesChecked": 113,
    "browserUsed": false,
    "aiUsed": false,
    "unconfirmed": [],
    "notes": [
      "Browser checks were skipped for this scan; cookie timing was inferred from the page source.",
      "SSL, HTTP redirect and email DNS checks were skipped because the target is a local address."
    ],
    "engineVersion": "2026.12.04-r5"
  }
}
```

## Reading results

- **`score`**: 0–100, and higher is better. 100 means none of the rules that ran found an issue; it is not a compliance certificate. Any open critical finding keeps the score below 75, and any open high finding keeps it below 90. `needs_review` findings count for less and never trigger those caps.
- **`severity`**: `critical`, `high`, `medium` or `low`, the rule's estimate of the potential impact if the finding is real.
- **`confidenceLabel`**:
  - `proven`: directly observed, for example in response headers, TLS, DNS or browser behaviour;
  - `likely`: supported by the page or policy text, which is quoted in the evidence;
  - `needs_review`: depends on facts about the business that can't be seen from outside, or on weak evidence. Check these by hand.
- **`evidence`**: short excerpts, each with the URL where it was seen. **`fix`** has a summary and steps, and sometimes a code snippet. **`laws`** links the legal sources.
- **`summary.notes`**: read these first. They say what was skipped, and when results are less reliable (for example a bot check or an almost empty page).
- **`summary.unconfirmed`**: checks that matched but couldn't be confirmed on this scan, such as tracker timing in a fetch-only scan. They are not counted in the score. The CLI's text output doesn't list them yet; use `--json`.

If a finding is wrong, please report it with the [false-positive form](https://github.com/Steamer1275/looksclear-engine/issues/new?template=false_positive.yml). A minimal HTML snippet or set of response headers that reproduces it is more useful than a URL.

## Optional integrations

None of these is installed with the package, and all are off by default.

| Feature | Install | Turn on |
| --- | --- | --- |
| Rendered-page and cookie-consent checks | `npm install playwright`, then `npx playwright install chromium` | `--browser` / `browser: true` |
| axe-core accessibility checks (they run inside browser mode) | `npm install axe-core`, plus Playwright as above | `--browser` / `browser: true` |
| AI privacy-policy reading (sends policy text to Anthropic) | `npm install @anthropic-ai/sdk`, and set `ANTHROPIC_API_KEY` | `--ai` / `ai: true` |

If a requested integration isn't available, the scan still completes (exit 0) with fetch-only checks. Check `summary.browserUsed` and `summary.aiUsed`, or `browser=` and `ai=` in the CLI's first output line. See the [API reference](docs/api.md) for all options.

## Scan modes

`scanWebsite()` and the CLI always run in **passive** mode: the engine's own requests are GET/HEAD requests for public pages, assets and well-known files, within a budget of 70 requests and 14 pages. In browser mode, Chromium also loads each page as a visitor's browser would, including the page's own scripts and subresources.

The lower-level `runScan()` also has a **verified** mode for services that have already proved the requester controls the target. It raises the budget (120 requests, 30 pages) and adds active, read-only probes: a harmless redirect-test URL, requests for exposed `/.git`, `/.env`, `/.svn` and `/.DS_Store` files, certificate-transparency lookups, and read checks against Supabase or Firebase backends whose public keys the site ships. Because these probes go beyond normal browsing, `runScan` refuses verified mode unless you also pass `ownershipVerified: true`:

```ts
import { runScan } from "@looksclear/engine";

// Only after your own application has verified ownership (for example with a DNS TXT record).
await runScan({ url, mode: "verified", ownershipVerified: true, questionnaire: {}, jurisdictions: ["UK", "EU", "US"], allowedPacks: ["core"], useBrowser: false, useAI: false });
```

The engine does not check ownership itself. Never set `ownershipVerified` from user input alone.

## Limitations

Fetch-only scans cannot observe JavaScript-only behavior or user interaction. Browser mode sends Chromium HTTP(S) and WSS traffic through a guarded proxy, including redirects and subresources; loopback is not bypassed. WebRTC relies on a Chromium flag, non-HTTP schemes are not proxied, and a Chromium defect could bypass proxying. Multi-tenant deployments should also deny private, link-local, and metadata egress at the network layer. Plugins run in-process and must be trusted. See [security guidance](docs/security.md).

The scanner can miss authenticated content and bot-protected pages, and cannot establish every business fact, determine legal compliance, or certify a site.

## Network requests

A scan requests public pages from the target, its `robots.txt`, sitemap-listed pages, linked policies, `security.txt`, and same-site assets. Browser mode also loads page subresources and can contact third-party hosts referenced by the target. Hostname and related DNS record checks use the system DNS resolver. The TLS probe connects to the target's vetted address using SNI and sends no application data. Verified checks can send a benign redirect-test URL to the target and make read-only probes of target paths and backends.

Requests identify themselves as `LooksClearBot/1.0` and honour `robots.txt` for the `looksclearbot` token. The user agent links to this project's [security notes](SECURITY.md) by default; if you run the engine as a service, set `LOOKSCLEAR_BOT_INFO_URL` to your own scanning-policy page so site owners can reach you.

Some checks contact other services:

- SEC-014 sends up to eight detected front-end library name/version pairs, labelled with the npm ecosystem, to `api.osv.dev`. There is currently no option to disable this lookup.
- Verified-mode subdomain checks send the target's registrable domain to `crt.sh` to search certificate-transparency records.
- If the target has no HSTS header and the bundled preload data cannot answer, the target hostname and registrable domain are queried at `hstspreload.org`.
- In verified mode, if target code exposes a Supabase project URL and public key, the scanner sends that public key to its project API to check API metadata, storage buckets, and up to 25 tables with a one-row limit. If target code exposes a Firebase database URL or project identifier, it makes a shallow read request to that database. Row and database contents are checked in memory and are not stored; findings name only the readable tables, listable storage buckets or readable database host.
- If a privacy policy is found, AI policy reading is explicitly enabled, and the operator has configured an Anthropic API key, the policy URL and text (up to 300,000 characters) are sent to Anthropic.

## Docs index

- [API reference](docs/api.md)
- [Examples](examples)
- [Architecture](docs/architecture.md)
- [Security model](docs/security.md)
- [Testing and coverage](docs/testing.md)
- [Rule catalog](docs/rules.md)
- [Writing custom rules](docs/writing-rules.md)
- [Versioning](docs/versioning.md)
- [Changelog](CHANGELOG.md)

## Development

```sh
npm ci
npm run typecheck      # TypeScript, strict
npm run lint           # stricter compiler checks: unused code, implicit returns, switch fall-through
npm test               # unit and loopback integration tests (Vitest)
npm run build          # dist/ bundle and declarations
npm run test:package   # pack, install the tarball in a scratch project, import it and run the CLI
npm run docs:rules     # regenerate docs/rules.md and docs/rule-coverage.json
```

Tests use local fixture servers. See [CONTRIBUTING.md](CONTRIBUTING.md) for rule changes and pull requests.

## Contributing, security, and licence

- Contributing: see [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Use the issue forms to report a [bug](https://github.com/Steamer1275/looksclear-engine/issues/new?template=bug_report.yml) or a [false positive](https://github.com/Steamer1275/looksclear-engine/issues/new?template=false_positive.yml), or to [propose a rule](https://github.com/Steamer1275/looksclear-engine/issues/new?template=new_rule.yml).
- Security: report vulnerabilities privately through [GitHub private vulnerability reporting](https://github.com/Steamer1275/looksclear-engine/security/advisories/new) or `security@looksclear.com`, as described in [SECURITY.md](SECURITY.md). Please don't open public issues for vulnerabilities.
- Maintainer: the project is maintained by the LooksClear founder ([@Steamer1275](https://github.com/Steamer1275)). It is a small project, so response times are best effort.
- Roadmap: see [ROADMAP.md](ROADMAP.md).

Released under the [MIT licence](LICENSE). Copyright (c) 2026 LooksClear. Third-party attributions are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Relationship to the hosted service

This engine was extracted from the scanner behind the hosted LooksClear service at looksclear.com. The hosted service currently runs its own copy of that scanner inside its application repository rather than depending on this npm package, so the two can differ. Accounts, dashboards and other application features of the hosted service are not part of this package.
