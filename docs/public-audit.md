# Public release snapshot audit

This report describes the public `@looksclear/engine` 0.1.0 release snapshot. The "Original export snapshot" section records the audit made when the package was exported from its original repository; the "Release preparation re-check" section reflects the tree prepared for release.

## Source review

The source review searched for copyright and licence notices, adaptation references, and large embedded files. The only large data file is `src/data/hsts-preload.json` (104,787 bytes), derived from Chromium's `transport_security_state_static.json`; its `updated` field is `2026-11-24`. `THIRD_PARTY_NOTICES.md` includes the provenance and Chromium BSD-3-Clause licence text. Runtime npm dependencies are external and carry their own licences.

Other source matches are rule or detector text about licensing and copyright, public legal/reference citations, generic phrases, and a lodash version-detection regex. The remaining files larger than 16 KB are TypeScript rule, detector, vendor, or engine source. The challenge fixtures use synthetic identifiers and content; the shop fixture uses `.example` domains.

## Release preparation re-check (2026-12-07)

Before the first public push, the working tree and every commit in the Git history at the time (the original export commit and the release-preparation commit) were scanned again for credential patterns (cloud, Anthropic, OpenAI, GitHub, npm, Slack, Stripe, Supabase secret and Google API keys, private-key headers, JWTs), personal email addresses, absolute Windows user paths and Supabase project URLs. There were two matches, both synthetic test fixtures in `test/rule-detectors.test.ts`: AWS's documented example access key (SEC-009 test) and an unsigned `alg: none` JWT whose payload holds only `sub` (SEC-024 test). The commit author uses a GitHub `noreply` address. The packed tarball contains 45 files (`dist/`, `package.json`, `README.md`, `LICENSE`, `CHANGELOG.md`, `SECURITY.md` and `THIRD_PARTY_NOTICES.md`) and no source, tests, scripts, CI files or env files; `npm run test:package` checks this on every CI run. Production dependencies are MIT, BSD-2-Clause or ISC licensed.

## Original export snapshot

The exported Git tree has 111 tracked files and one commit. Its tracked paths exactly match the `packages/engine` subtree at the source revision; no paths outside that package subtree are present. The package dry-run listed 45 files, with a compressed size of 332.3 kB and an unpacked size of 1.2 MB.

The case-insensitive pattern audit covered 150 readable text files in the export working tree (excluding Git metadata and `node_modules`) and the full `git log --all -p` output, including the 21,913-line patch. It found 282 matching occurrences across 26 working-tree files and 113 in the full log: 111 across 22 package paths and two in the export commit's author metadata. The author matches are Git metadata, not package content. Provider names appeared only in generic detector, vendor, rule, documentation, citation, notice, or public HSTS preload content. Credential-shaped matches were detector patterns or an intentionally unsigned synthetic JWT in the SEC-024 detector test. No private project identifiers, customer scan outputs, credentials, absolute machine paths, deployment identifiers, or personal handles were found.

Gitleaks 8.30.1 scanned the single-commit history and reported two findings. The JWT finding at `test/rule-detectors.test.ts:722` is the synthetic unsigned test input; the generic API-key finding at `src/data/hsts-preload.json:1` matches a public hostname in the bundled Chromium HSTS data. Both were reviewed and are false positives; no credential material was identified.
