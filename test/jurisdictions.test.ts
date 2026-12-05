import { describe, expect, it } from "vitest";
import { RULES_BY_ID, scanWebsite } from "../src";
import { fixtureHandler, startServer } from "./helpers";

describe("jurisdiction filtering", () => {
  it("limits findings to US rules and checks fewer rules than all jurisdictions", async () => {
    const site = await startServer(fixtureHandler("bad-shop"));
    try {
      const all = await scanWebsite(site.url, { allowPrivateTargets: true, jurisdictions: ["UK", "EU", "US"] });
      const us = await scanWebsite(site.url, { allowPrivateTargets: true, jurisdictions: ["US"] });
      expect(us.summary.rulesChecked).toBeLessThan(all.summary.rulesChecked);
      for (const issue of us.issues) {
        const rule = RULES_BY_ID[issue.ruleId];
        expect(rule.jurisdictions.some((jurisdiction) => jurisdiction === "US" || jurisdiction === "US-STATE"), issue.ruleId).toBe(true);
      }
    } finally {
      await site.close();
    }
  });

  it("limits findings to UK rules and checks fewer rules than all jurisdictions", async () => {
    const site = await startServer(fixtureHandler("bad-shop"));
    try {
      const all = await scanWebsite(site.url, { allowPrivateTargets: true, jurisdictions: ["UK", "EU", "US"] });
      const uk = await scanWebsite(site.url, { allowPrivateTargets: true, jurisdictions: ["UK"] });
      expect(uk.summary.rulesChecked).toBeLessThan(all.summary.rulesChecked);
      for (const issue of uk.issues) {
        const rule = RULES_BY_ID[issue.ruleId];
        expect(rule.jurisdictions.includes("UK"), issue.ruleId).toBe(true);
      }
    } finally {
      await site.close();
    }
  });
});
