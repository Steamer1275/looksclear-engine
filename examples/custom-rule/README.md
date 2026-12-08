# Custom rule

`rule.ts` adds a support-link check that is intentionally distinct from the built-in privacy/contact rules. Register it with `scanWebsite(url, { rules: [supportRule], detectors: { "example.support_link": supportDetector } })`. Example integration coverage is in `test/examples.test.ts`.

The file imports from `../../src` so it typechecks against this repository's source. In your own project, change the import to `@looksclear/engine`. Custom rules work through the API only; the CLI doesn't load plugins.
