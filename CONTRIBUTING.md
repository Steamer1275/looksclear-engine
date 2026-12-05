# Contributing

Use Node.js 22.19.0 or newer. Run `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, `npm run examples:typecheck`, and `npm run examples:test`.

For rule changes, check the legal source and jurisdiction, preserve stable IDs, add positive and compliant-negative tests, avoid secrets in evidence, update generated rule docs, and bump `ENGINE_VERSION` when findings change. Document behavior changes in `CHANGELOG.md`; do not change severity or scoring without explicit review.

Keep pull requests focused and include rationale and test output. Sign commits with `git commit -s` under the DCO. Reviews consider correctness, security, evidence quality, compatibility, and tests.
