# @looksclear/engine

Passive website risk assessment for privacy, accessibility, consumer information, and security.

[![CI](https://github.com/Steamer1275/looksclear-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/Steamer1275/looksclear-engine/actions/workflows/ci.yml)
[![MIT licence](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)
[![Node.js >=22.19](https://img.shields.io/badge/Node.js-%3E%3D22.19-339933.svg)](https://nodejs.org/)

## What it is / isn't

LooksClear Engine checks public website evidence and reports potential risks. It is an automated risk assessment, not legal advice, a penetration test, a certification, or a determination that a business complies with the law.

## Features

- `scanWebsite()` API and `looksclear` CLI.
- 147 rules across UK, EU, and US jurisdictions, with evidence, severity, confidence, and a 0–100 score.
- Optional browser, accessibility, and AI policy integrations.
- Extensible rule and detector plugins with per-rule timeouts.

## Install

```sh
npm install @looksclear/engine
```

Requires Node.js 22.19.0 or later. Optional integrations are off by default.

From source:

```sh
git clone https://github.com/Steamer1275/looksclear-engine.git
cd looksclear-engine
npm ci
npm run build
npm pack
```

## Quick start

Start a small local fixture in one terminal:

```sh
node -e 'require("node:http").createServer((_,res)=>{res.writeHead(200,{"content-type":"text/html"});res.end("<!doctype html><html lang=en><head><title>Demo</title><meta name=viewport content=\"width=device-width\"></head><body><main><h1>Demo site</h1></main></body></html>")}).listen(4173,"127.0.0.1")'
```

Then run this in another terminal from a project where the package is installed:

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

Exit codes: `0` scan completed, `1` a configured threshold failed, `2` usage error, and `3` blocked or failed scan. Fetch-only is the default; `--browser` and `--ai` opt in to optional integrations.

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
    "rulesChecked": 147,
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

## Limitations

Fetch-only scans cannot observe JavaScript-only behavior or user interaction. Browser mode sends Chromium HTTP(S) and WSS traffic through a guarded proxy, including redirects and subresources; loopback is not bypassed. WebRTC relies on a Chromium flag, non-HTTP schemes are not proxied, and a Chromium defect could bypass proxying. Multi-tenant deployments should also deny private, link-local, and metadata egress at the network layer. Plugins run in-process and must be trusted. See [security guidance](docs/security.md).

The scanner can miss authenticated content and bot-protected pages, and cannot establish every business fact, determine legal compliance, or certify a site.

## Network requests

A scan requests public pages from the target, its `robots.txt`, sitemap-listed pages, linked policies, `security.txt`, and same-site assets. Browser mode also loads page subresources and can contact third-party hosts referenced by the target. Hostname and related DNS record checks use the system DNS resolver. The TLS probe connects to the target's vetted address using SNI and sends no application data. Verified checks can send a benign redirect-test URL to the target and make read-only probes of target paths and backends.

Some checks contact other services:

- SEC-014 sends up to eight detected front-end library name/version pairs, labelled with the npm ecosystem, to `api.osv.dev`. There is currently no option to disable this lookup.
- Verified-mode subdomain checks send the target's registrable domain to `crt.sh` to search certificate-transparency records.
- If the target has no HSTS header and the bundled preload data cannot answer, the target hostname and registrable domain are queried at `hstspreload.org`.
- In verified mode, if target code exposes a Supabase project URL and public key, the scanner sends that public key to its project API to check API metadata, storage buckets, and up to 25 tables with a one-row limit. If target code exposes a Firebase database URL or project identifier, it makes a shallow read request to that database. Responses are checked in memory and are not included in findings.
- If a privacy policy is found, AI policy reading is explicitly enabled, and the operator has configured an Anthropic API key, the policy URL and text (up to 300,000 characters) are sent to Anthropic.

## Docs index

- [API reference](docs/api.md)
- [Architecture](docs/architecture.md)
- [Security model](docs/security.md)
- [Testing and coverage](docs/testing.md)
- [Rule catalog](docs/rules.md)
- [Writing custom rules](docs/writing-rules.md)

## Contributing, security, and licence

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

Released under the [MIT licence](LICENSE). Copyright (c) 2026 LooksClear. Third-party attributions are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Relationship to the hosted service

The hosted LooksClear service uses this engine and adds application features that are not part of the package.
