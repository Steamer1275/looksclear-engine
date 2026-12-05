# Custom rule

`rule.ts` adds a support-link check that is intentionally distinct from the built-in privacy/contact rules. Register it with `scanWebsite(url, { rules: [supportRule], detectors: { "example.support_link": supportDetector } })`. Example integration coverage is in `test/examples.test.ts`.
