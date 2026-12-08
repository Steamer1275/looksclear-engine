# Writing custom rules

A `Rule` has a stable `id`, `category`, `title`, `description`, default `severity`, `jurisdictions`, `packs`, `detection`, `laws`, `consequence`, and `fix`. `detection` identifies a method and detector name and may include `params` and `appliesWhen`. The exported `Rule` type is authoritative.

Detectors receive `(context: ScanContext, rule: Rule)` and return findings synchronously or asynchronously. Use `finding(rule, evidence, options)` and keep evidence short; never include credentials, full secrets, personal data, or large unredacted excerpts. Test a genuine positive and a compliant negative using local fixtures.

Choose confidence to match the evidence: direct observations can be strong; wording/page-selection inferences should be weaker; business-context checks require human review. Do not state legal conclusions.

Set confidence with the third argument of `finding()`, as a number from 0 to 1: `finding(rule, evidence, { confidence: 0.7 })`. The default is 0.8. Findings below 0.6 are labelled `needs_review`. Other passive findings from custom rules are labelled `likely`, or `needs_review` in the children, health, payments, ip, platform and employment categories. The engine can lower confidence further, for example when the home page came back almost empty. `proven` is mostly used for built-in checks that read raw responses (headers, TLS, DNS) and for browser and verified-mode observations.

Custom rules are available through the API only; the CLI does not load plugins.

## Worked example

```ts
import { defineDetector, defineRule, finding, scanWebsite } from "@looksclear/engine";

const supportRule = defineRule({
  id: "EXAMPLE-SUPPORT-001",
  category: "site_health",
  title: "Product page has no support link",
  description: "Looks for a link labelled help or support.",
  severity: "low",
  jurisdictions: ["UK", "EU", "US"],
  packs: ["core"],
  detection: { method: "passive", detector: "example.support_link" },
  laws: [],
  consequence: { summary: "Visitors may have difficulty finding support." },
  fix: { summary: "Link to support.", steps: ["Add a labelled help link."] },
});
const supportDetector = defineDetector((context, rule) =>
  context.pages.some((page) => page.links.some((link) => /\b(help|support)\b/i.test(link.text)))
    ? [] : [finding(rule, [{ url: context.home.finalUrl, detail: "No help/support link was found." }])],
);
// Scan a site you own. To try it offline, start the test page from the README quick start first.
const result = await scanWebsite("http://127.0.0.1:4319", {
  allowPrivateTargets: true, // only for a server you started yourself
  rules: [supportRule],
  detectors: { "example.support_link": supportDetector },
});
console.log(result.issues.filter((issue) => issue.ruleId === supportRule.id));
```

Custom IDs cannot collide with built-ins or other plugins; detector names cannot replace built-ins; missing detectors are rejected. A custom evaluation defaults to a 10-second timeout (`ruleTimeoutMs`). A thrown custom detector is recorded as `Custom rule "<id>" failed: <message>` in the scan notes; it does not silently disappear.

The timeout applies to asynchronous work. A synchronous infinite loop blocks the JavaScript event loop and cannot be interrupted in-process. Run untrusted plugins in a worker thread or child process that can be terminated.
