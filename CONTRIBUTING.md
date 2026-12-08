# Contributing

Thanks for helping improve LooksClear Engine. Bug reports, false-positive reports, new rule proposals, documentation fixes and code changes are all welcome. By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

Please report security vulnerabilities privately as described in [SECURITY.md](SECURITY.md), not in a public issue.

## Ways to contribute

- **False positives and false negatives.** Use the [false-positive form](https://github.com/Steamer1275/looksclear-engine/issues/new?template=false_positive.yml). Include the rule ID, the evidence the scanner reported, and why it is wrong. A minimal HTML snippet that reproduces it is the most useful thing you can send. Please do not post live secrets or customer data.
- **New rules.** Use the "Propose a rule" issue form first, so the legal source, jurisdiction and detection approach can be agreed before you write code.
- **Bugs.** Use the "Bug report" form with the package version, Node.js version, the command or code you ran, and the full error.
- **Docs and examples.** Small fixes can go straight to a pull request.

## Development setup

Use Node.js 22.19.0 or newer.

```sh
git clone https://github.com/Steamer1275/looksclear-engine.git
cd looksclear-engine
npm ci
```

Browser-mode tests need Chromium for Playwright: `node node_modules/playwright/cli.js install chromium`. Locally, the Chromium tests are skipped if it cannot launch; in CI they fail instead.

## Checks to run before a pull request

CI runs all of these on Node.js 22 and 24:

```sh
npm run typecheck          # strict TypeScript
npm run lint               # unused code, implicit returns, switch fall-through
npm test                   # unit and loopback integration tests
npm run build              # dist/ bundle and declarations
npm run examples:typecheck # examples compile against the public API
npm run docs:rules         # regenerate docs/rules.md and docs/rule-coverage.json; commit any change
npm run test:package       # pack, install the tarball in a scratch project, exercise API, types and CLI
```

Tests must not depend on the public internet. Use the loopback fixture servers in `test/helpers.ts`.

## Rule changes

- Check the legal source and jurisdiction, and cite it in the rule's `laws`. Describe risk; do not state legal conclusions.
- Rule IDs are stable public identifiers. Never reuse or renumber an ID.
- Add a positive test (the rule fires) and a compliant negative test (it does not) and list both in `test/rule-coverage.manifest.ts`.
- Keep evidence short. Never put credentials, full secrets, personal data or large unredacted excerpts in evidence.
- Choose confidence to match the evidence: direct observations can be `proven`; wording or page-selection inferences should be weaker; business-context checks need `needs_review`.
- Run `npm run docs:rules` and commit the regenerated docs.
- Bump `ENGINE_VERSION` in `src/version.ts` when findings or scores could change for an existing site.
- Do not change a rule's severity or the scoring model without an issue discussing it first.

Where things live:

- Rule definitions are in `src/rules/`, grouped by area:
  - `privacy.ts`: privacy and cookies (`PRV-`, `CKE-`);
  - `security.ts`: headers, TLS and exposure (`SEC-`);
  - `appsec.ts`: application-security checks, including verified-mode and repository checks (`SEC-`);
  - `ai-consumer.ts`: AI and consumer information (`AI-`, `CON-`);
  - `marketing-access.ts`: marketing, accessibility, children and user content (`MKT-`, `ACC-`, `KID-`, `UGC-`);
  - `other.ts`: employment, health, IP, site health, payments and platform (`EMP-`, `HLT-`, `IP-`, `OPS-`, `PAY-`, `PLT-`).
- Legal sources shared between rules are in `src/rules/sources.ts`.
- Detectors are in `src/detectors/*.ts` and registered in `src/detectors/index.ts`.

A check that only your own application needs doesn't have to live here: write it as a plugin instead. See [Writing custom rules](docs/writing-rules.md) for the plugin API and for the rule and detector contract.

## Network and security changes

Changes to `src/engine/net.ts`, `src/engine/browser-proxy.ts`, redirect handling or any new outbound request need tests in `test/security.test.ts` (or the browser proxy tests) that show private and metadata addresses stay blocked. New requests to third-party services must be documented under "Network requests" in the README and "Outbound requests" in SECURITY.md. Requests that go beyond normal browsing belong in verified mode only.

## Pull requests

- Keep each pull request focused on one change, and explain why it is needed.
- Include the commands you ran and their results.
- Add a `CHANGELOG.md` entry under the unreleased version for anything a user would notice.
- Sign off your commits (`git commit -s`) to certify the [Developer Certificate of Origin](https://developercertificate.org/).

Reviews look at correctness, security, evidence quality, compatibility and tests.

## Licence

By contributing, you agree that your contributions are licensed under the [MIT licence](LICENSE).
