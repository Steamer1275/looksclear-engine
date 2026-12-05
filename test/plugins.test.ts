import { afterEach, describe, expect, it } from "vitest";
import { defineDetector, defineRule, finding, RULES, scanWebsite, type ScanWebsiteOptions } from "../src";
import { ScanTimeoutError } from "../src/engine/net";
import type { Rule } from "../src/types";
import { fixtureHandler, startServer } from "./helpers";

function hangingPluginRule(id: string): Rule {
  return {
    id,
    category: "consumer",
    title: "Hanging plugin test",
    description: "Exercises custom detector timeout handling.",
    severity: "low",
    jurisdictions: ["UK"],
    packs: ["core"],
    detection: { method: "passive", detector: "test.hanging" },
    laws: [],
    consequence: { summary: "Test only." },
    fix: { summary: "Test only.", steps: ["No action."] },
  };
}

describe("plugin rules and detectors", () => {
  let close: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await close?.();
    close = undefined;
  });

  it("runs a custom detector with a custom rule", async () => {
    const site = await startServer(fixtureHandler("bad-shop"));
    close = site.close;
    const customRule = defineRule({
      id: "CUSTOM-SHOP-001",
      category: "consumer",
      title: "Fixture product text found",
      description: "Checks for a fixture-specific product heading.",
      severity: "low",
      jurisdictions: ["UK"],
      packs: ["core"],
      detection: { method: "passive", detector: "fixture.product_heading" },
      laws: [],
      consequence: { summary: "Custom fixture rule." },
      fix: { summary: "No action.", steps: ["Review this custom check."] },
    });
    const customDetector = defineDetector((context, rule) =>
      context.home.text.includes("Best handmade mug") ? [finding(rule, [{ detail: "The fixture product heading is present." }])] : [],
    );
    const result = await scanWebsite(site.url, {
      allowPrivateTargets: true,
      rules: [customRule],
      detectors: { "fixture.product_heading": customDetector },
    });
    expect(result.issues.map((issue) => issue.ruleId)).toContain("CUSTOM-SHOP-001");
  });

  it("rejects every invalid plugin registration before network access", async () => {
    const customRule: Rule = {
      id: "CUSTOM-TEST",
      category: "consumer",
      title: "Custom test",
      description: "Validation test",
      severity: "low",
      jurisdictions: ["UK"],
      packs: ["core"],
      detection: { method: "passive", detector: "test.detector" },
      laws: [],
      consequence: { summary: "Test." },
      fix: { summary: "Test.", steps: ["Test."] },
    };
    const detector = defineDetector(() => []);
    const invalidConfigurations: ScanWebsiteOptions[] = [
      { rules: [{ ...customRule, id: RULES[0].id }], detectors: { "test.detector": detector } },
      { rules: [customRule, { ...customRule }], detectors: { "test.detector": detector } },
      { rules: [customRule], detectors: { "text.pattern": detector } },
      { rules: [{ ...customRule, detection: { method: "passive" as const, detector: "missing.detector" } }], detectors: {} },
    ];
    for (const config of invalidConfigurations) {
      await expect(scanWebsite("https://example.com", config)).rejects.toBeInstanceOf(TypeError);
    }
  });

  it("skips a custom rule whose detector exceeds its per-rule timeout", async () => {
    const site = await startServer(fixtureHandler("good-shop"));
    close = site.close;
    const timedRule = hangingPluginRule("CUSTOM-TIMEOUT-001");
    const result = await scanWebsite(site.url, {
      allowPrivateTargets: true,
      rules: [timedRule],
      detectors: { "test.hanging": async () => new Promise<never>(() => {}) },
      ruleTimeoutMs: 20,
    });
    expect(result.issues.map((issue) => issue.ruleId)).not.toContain(timedRule.id);
    expect(result.summary.notes.some((note) => note.includes(timedRule.id) && note.includes("was skipped"))).toBe(true);
  });

  it("does not hang when a plugin detector never settles", async () => {
    const site = await startServer(fixtureHandler("good-shop"));
    close = site.close;
    const timedRule = hangingPluginRule("CUSTOM-TIMEOUT-002");
    const started = Date.now();
    const result = await scanWebsite(site.url, {
      allowPrivateTargets: true,
      rules: [timedRule],
      detectors: { "test.hanging": () => new Promise<never>(() => {}) },
      ruleTimeoutMs: 25,
    });
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(result.summary.notes.some((note) => note.includes(timedRule.id) && note.includes("was skipped"))).toBe(true);
  });

  it("uses the scan deadline when a plugin detector outlives its rule timeout", async () => {
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const site = await startServer((request, response) => {
      if (request.url === "/robots.txt") response.writeHead(404).end();
      else response.writeHead(request.url === "/" ? 200 : 404, { "content-type": "text/html" })
        .end(request.url === "/" ? '<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body>Small fixture</body></html>' : "");
    });
    close = site.close;
    const timedRule = hangingPluginRule("CUSTOM-OVERALL-TIMEOUT-001");
    const startedAt = Date.now();
    const scan = scanWebsite(site.url, {
      allowPrivateTargets: true,
      rules: [timedRule],
      detectors: {
        "test.hanging": () => {
          markStarted();
          return new Promise<never>(() => {});
        },
      },
      timeoutMs: 3_500,
      ruleTimeoutMs: 10_000,
    });

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Custom detector did not start before the scan deadline")), 3_000);
      started.then(() => {
        clearTimeout(timer);
        resolve();
      }, reject);
    });
    await expect(scan).rejects.toBeInstanceOf(ScanTimeoutError);
    expect(Date.now() - startedAt).toBeLessThan(4_500);
  }, 8_000);

  it("records thrown custom-rule errors as notes", async () => {
    const site = await startServer((request, response) => {
      if (request.url === "/robots.txt") response.writeHead(404).end();
      else response.writeHead(request.url === "/" ? 200 : 404, { "content-type": "text/html" })
        .end(request.url === "/" ? '<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body>Small fixture</body></html>' : "");
    });
    close = site.close;
    const brokenRule = hangingPluginRule("CUSTOM-THROWS-001");
    const result = await scanWebsite(site.url, {
      allowPrivateTargets: true,
      rules: [brokenRule],
      detectors: { "test.hanging": () => { throw new Error("fixture failure"); } },
    });

    expect(result.summary.notes).toContain('Custom rule "CUSTOM-THROWS-001" failed: fixture failure');
  });
});
