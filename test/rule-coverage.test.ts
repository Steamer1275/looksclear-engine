import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { RULES } from "../src/rules";
import { EXPECTED_RULE_IDS, RULE_COVERAGE_MANIFEST, UNTESTABLE_OFFLINE } from "./rule-coverage.manifest";

const testRoot = path.dirname(fileURLToPath(import.meta.url));

async function testFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await testFiles(full)));
    else if (entry.isFile() && /\.test\.tsx?$/.test(entry.name)) files.push(full);
  }
  return files;
}

describe("rule coverage manifest", () => {
  it("contains every current rule ID exactly once", () => {
    expect(new Set(EXPECTED_RULE_IDS).size).toBe(EXPECTED_RULE_IDS.length);
    expect(Object.keys(RULE_COVERAGE_MANIFEST).sort()).toEqual(RULES.map((rule) => rule.id).sort());
    expect(Object.keys(UNTESTABLE_OFFLINE).sort()).toEqual(
      Object.entries(RULE_COVERAGE_MANIFEST).filter(([, entry]) => entry.untestableOffline).map(([id]) => id).sort(),
    );
  });

  it("names only positive and negative tests that exist in the package test suite", async () => {
    const sources = await Promise.all((await testFiles(testRoot)).map((file) => readFile(file, "utf8")));
    const suite = sources.join("\n");
    for (const [id, coverage] of Object.entries(RULE_COVERAGE_MANIFEST)) {
      if (coverage.untestableOffline) {
        expect(coverage.untestableOffline.trim(), id).not.toBe("");
        continue;
      }
      for (const testName of [coverage.positive, coverage.negative]) {
        if (testName) expect(suite, `${id}: ${testName}`).toContain(testName);
      }
    }
  });
});
