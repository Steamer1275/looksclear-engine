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

This is a pre-release snapshot of `0.1.0`: the source is public, but the package has not been published to npm yet and no release has been tagged. The engine was extracted from the scanner behind the hosted LooksClear service, but it is new as a standalone package: expect API changes before 1.0, and see [versioning](docs/versioning.md) for what counts as breaking. Bug reports and false-positive reports are welcome.

## Install

Requires Node.js 22.19.0 or later. Optional integrations are off by default.

Until the first npm release, build and pack the package from source:

```sh
git clone https://github.com/Steamer1275/looksclear-engine.git
cd looksclear-engine
npm ci
npm run build
npm pack            # writes looksclear-engine-0.1.0.tgz
```

Then install the tarball in your own project:

```sh
npm install /path/to/looksclear-engine/looksclear-engine-0.1.0.tgz
```

Once a release is published, this will become `npm install @looksclear/engine`.

## Quick start

Start a small local fixture in one terminal:

```sh
node -e 'require("node:http").createServer((_,res)=>{res.writeHead(200,{"content-type":"text/html"});res.end("<!doctype html><html lang=en><head><title>Demo</title><meta name=viewport content=\"width=device-width\"></head><body><main><h1>Demo site</h1></main></body></html>")}).listen(4173,"127.0.0.1")'
```

Then run this in another terminal from a project where the package is installed (see [Install](#install)):

```sh
node --input-type=module -e 'import { scanWebsite } from "@looksclear/engine"; const result=await scanWebsite("http://127.0.0.1:4173",{allowPrivateTargets:true}); console.log(result.score,result.issues.map(({ruleId,title})=>({ruleId,title})))'
```

This loopback example is for an offline smoke test. For a real scan, use a public site you own or have permission to assess, and leave `allowPrivateTargets` disabled.

## CLI and exit codes

```sh
npx looksclear http://127.0.0.1:4173 --allow-private
npx looksclear http://127.0.0.1:4173 --allow-private --json --jurisdictions UK,EU --packs core,ecommerce
npx looksclear http://127.0.0.1:4173 --allow-private --fail-under 80 --fail-on high --timeout 120
```

Exit codes: `0` scan completed, `1` a configured threshold failed, `2` usage error, and `3` blocked or failed scan. Fetch-only is the default; `--browser` and `--ai` opt in to optional integrations. The CLI always runs passive scans.

To gate a CI pipeline on a staging site you own, see [examples/ci-gate](examples/ci-gate).

## JSON output

The CLI's `--json` output includes the score, ranked findings, evidence, and run summary. This trimmed excerpt is from a loopback fixture run:

```json
{
  "url": "http://127.0.0.1:4173/",
  "score": 97,
  "issues": [
    {
      "ruleId": "SEC-004",
      "severity": "medium",
      "title": "No Content Security Policy",
      "confidenceLabel": "needs_review"
    },
    {
      "ruleId": "SEC-006",
      "severity": "low",
      "title": "No clickjacking protection",
      "confidenceLabel": "needs_review"
    },
    {
      "ruleId": "SEC-007",
      "severity": "low",
      "title": "No Referrer-Policy header",
      "confidenceLabel": "needs_review"
    },
    {
      "ruleId": "SEC-008",
      "severity": "low",
      "title": "No Permissions-Policy header",
      "confidenceLabel": "needs_review"
    }
  ],
  "summary": {
    "counts": { "critical": 0, "high": 0, "medium": 1, "low": 3 },
    "rulesChecked": 102,
    "browserUsed": false,
    "aiUsed": false
  }
}
```

## Optional integrations

- Playwright enables rendered-page and consent checks.
- `axe-core` enables browser accessibility checks.
- The Anthropic SDK enables AI policy reading with the operator's API key.

These optional peer dependencies are off by default. See the [API reference](docs/api.md) for options.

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

- Contributing: see [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Use the issue templates for bugs, false positives and new rules.
- Security: report vulnerabilities privately through [GitHub private vulnerability reporting](https://github.com/Steamer1275/looksclear-engine/security/advisories/new) or `security@looksclear.com`, as described in [SECURITY.md](SECURITY.md). Please don't open public issues for vulnerabilities.
- Maintainer: the project is maintained by the LooksClear founder ([@Steamer1275](https://github.com/Steamer1275)). It is a small project, so response times are best effort.
- Roadmap: see [ROADMAP.md](ROADMAP.md).

Released under the [MIT licence](LICENSE). Copyright (c) 2026 LooksClear. Third-party attributions are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Relationship to the hosted service

This engine was extracted from the scanner behind the hosted LooksClear service at looksclear.com. The hosted service currently runs its own copy of that scanner inside its application repository rather than depending on this npm package, so the two can differ. Accounts, dashboards and other application features of the hosted service are not part of this package.
