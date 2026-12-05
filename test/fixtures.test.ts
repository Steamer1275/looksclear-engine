import { afterEach, describe, expect, it } from "vitest";
import { scanWebsite, type ScanWebsiteOptions } from "../src";
import { BROWSER_ONLY } from "../src/engine";
import { RULES } from "../src/rules";
import { fixtureHandler, startServer } from "./helpers";

const sites: { close: () => Promise<void> }[] = [];

afterEach(async () => {
  await Promise.all(sites.splice(0).map((site) => site.close()));
});

async function fixture(shop: "good-shop" | "bad-shop") {
  const site = await startServer(fixtureHandler(shop));
  sites.push(site);
  return site;
}

describe("shop fixtures", () => {
  it("finds natural issues on the bad shop that are absent from the good shop", async () => {
    const badSite = await fixture("bad-shop");
    const goodSite = await fixture("good-shop");
    const options: ScanWebsiteOptions = { allowPrivateTargets: true, jurisdictions: ["UK", "EU", "US"] };
    const [bad, good] = await Promise.all([
      scanWebsite(badSite.url, options),
      scanWebsite(goodSite.url, options),
    ]);
    const badIds = new Set(bad.issues.map((issue) => issue.ruleId));
    const goodIds = new Set(good.issues.map((issue) => issue.ruleId));
    const expected = [
      "PRV-001",
      "CON-001",
      "CON-004",
      "CKE-005",
      "PRV-007",
      "ACC-001",
      "ACC-003",
      "ACC-004",
      "ACC-011",
      "ACC-015",
      "OPS-004",
      "SEC-004",
      "SEC-006",
      "SEC-007",
      "SEC-008",
      "SEC-026",
    ];
    const expectedDetails: Record<string, { severity: string; confidenceLabel: string }> = {
      "PRV-001": { severity: "critical", confidenceLabel: "likely" },
      "CON-001": { severity: "high", confidenceLabel: "likely" },
      "CON-004": { severity: "medium", confidenceLabel: "needs_review" },
      "CKE-005": { severity: "medium", confidenceLabel: "likely" },
      "PRV-007": { severity: "medium", confidenceLabel: "likely" },
      "ACC-001": { severity: "medium", confidenceLabel: "likely" },
      "ACC-003": { severity: "high", confidenceLabel: "needs_review" },
      "ACC-004": { severity: "low", confidenceLabel: "likely" },
      "ACC-011": { severity: "low", confidenceLabel: "likely" },
      "ACC-015": { severity: "medium", confidenceLabel: "likely" },
      "OPS-004": { severity: "medium", confidenceLabel: "likely" },
      "SEC-004": { severity: "medium", confidenceLabel: "proven" },
      "SEC-006": { severity: "low", confidenceLabel: "proven" },
      "SEC-007": { severity: "low", confidenceLabel: "proven" },
      "SEC-008": { severity: "low", confidenceLabel: "proven" },
      "SEC-026": { severity: "medium", confidenceLabel: "needs_review" },
    };
    const found = [...badIds].join(", ");

    for (const id of expected) expect(badIds, `bad shop should trigger ${id}; found: ${found}`).toContain(id);
    for (const id of expected) expect(goodIds, `good shop should not trigger ${id}`).not.toContain(id);
    for (const id of expected) {
      expect(bad.issues.find((issue) => issue.ruleId === id), id).toMatchObject(expectedDetails[id]);
    }
    for (const rule of RULES.filter((candidate) =>
      candidate.detection.method === "browser" || BROWSER_ONLY.has(candidate.detection.detector),
    )) {
      const issue = bad.issues.find((candidate) => candidate.ruleId === rule.id);
      if (issue) expect(issue.confidenceLabel, rule.id).toBe("needs_review");
    }
    expect(badIds.size).toBeGreaterThanOrEqual(8);
    expect(good.score).toBeGreaterThan(bad.score + 5);
  });
});
