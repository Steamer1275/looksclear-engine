import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scanAndGate } from "../examples/ci-gate/gate";
import { writeBatchReport } from "../examples/batch-report/report";
import { supportDetector, supportRule } from "../examples/custom-rule/rule";
import { scanWebsite } from "../src";
import { fixtureHandler, startServer } from "./helpers";

describe("examples on local fixtures", () => {
  const closers: (() => Promise<void>)[] = [];
  let tempDir: string | undefined;

  afterEach(async () => {
    await Promise.all(closers.splice(0).map((close) => close()));
    if (tempDir) await rm(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  });

  it("runs the CI gate against a loopback fixture", async () => {
    const site = await startServer(fixtureHandler("good-shop"));
    closers.push(site.close);
    const { result, passed } = await scanAndGate(site.url, 0, { allowPrivateTargets: true });
    expect(result.finalUrl).toContain("127.0.0.1");
    expect(passed).toBe(true);
  });

  it("runs a non-duplicate custom rule against a local fixture", async () => {
    const site = await startServer(fixtureHandler("bad-shop"));
    closers.push(site.close);
    const result = await scanWebsite(site.url, {
      allowPrivateTargets: true,
      rules: [supportRule],
      detectors: { "example.support_link": supportDetector },
    });
    expect(result.issues.map((issue) => issue.ruleId)).toContain(supportRule.id);
  });

  it("writes sequential Markdown and CSV reports and records blocked targets", async () => {
    const site = await startServer(fixtureHandler("good-shop"));
    closers.push(site.close);
    tempDir = await mkdtemp(path.join(os.tmpdir(), "engine-batch-"));
    const scanned = await writeBatchReport([site.url], path.join(tempDir, "scanned"), 0, { allowPrivateTargets: true });
    expect(scanned[0].status).toBe("scanned");
    expect(await readFile(path.join(tempDir, "scanned.md"), "utf8")).toContain("| Score |");
    expect(await readFile(path.join(tempDir, "scanned.csv"), "utf8")).toContain("needs_review");

    const blocked = await writeBatchReport([site.url], path.join(tempDir, "blocked"), 0);
    expect(blocked[0].status).toContain("blocked:");
  });
});
