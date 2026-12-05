import { defineDetector, defineRule, finding } from "../../src";

export const supportRule = defineRule({
  id: "EXAMPLE-SUPPORT-001",
  category: "site_health",
  title: "Support link is missing",
  description: "Looks for a link labelled help or support.",
  severity: "low",
  jurisdictions: ["UK", "EU", "US"],
  packs: ["core"],
  detection: { method: "passive", detector: "example.support_link" },
  laws: [],
  consequence: { summary: "Visitors may have difficulty finding support." },
  fix: { summary: "Link to support.", steps: ["Add a labelled help link."] },
});

export const supportDetector = defineDetector((context, rule) =>
  context.pages.some((page) => page.links.some((link) => /\b(help|support)\b/i.test(link.text)))
    ? [] : [finding(rule, [{ url: context.home.finalUrl, detail: "No help/support link was found." }])],
);
