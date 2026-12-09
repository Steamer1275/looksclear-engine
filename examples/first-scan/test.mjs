// Checks that the demo still does what the README says, against whichever engine version is installed.
//
//   npm test
//
// It asserts on rule IDs and score ranges rather than exact scores, because rule tuning in a later engine
// release can move a score by a few points without the demo being wrong.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ScanBlockedError, scanWebsite } from "@looksclear/engine";
import { startFixture } from "./fixture/server.mjs";
import { renderReport } from "./lib/render-report.mjs";

async function scanFixture(version) {
  const site = await startFixture({ version });
  try {
    return await scanWebsite(site.url, { allowPrivateTargets: true });
  } finally {
    await site.close();
  }
}

const before = await scanFixture("before");
const after = await scanFixture("after");
const ids = (result) => new Set(result.issues.map((i) => i.ruleId));

test("the flawed site gets a low score with findings across categories", () => {
  assert.ok(before.score < 60, `expected a low score, got ${before.score}`);
  const found = ids(before);
  // One deliberate problem per area; see the README table.
  for (const id of ["PRV-001", "SEC-009", "SEC-004", "SEC-014", "CON-017", "CON-016", "MKT-004", "ACC-001", "ACC-003", "ACC-013"]) {
    const hint = id === "SEC-014" ? " (this check looks up advisories at api.osv.dev, so it needs internet access)" : "";
    assert.ok(found.has(id), `expected ${id} in the "before" scan${hint}`);
  }
  for (const issue of before.issues) assert.ok(issue.evidence.length > 0, `${issue.ruleId} has no evidence`);
});

test("trackers are reported as unconfirmed without a browser, not scored", () => {
  const unconfirmed = new Set((before.summary.unconfirmed ?? []).map((u) => u.ruleId));
  assert.ok(unconfirmed.has("CKE-001"), "expected CKE-001 to be unconfirmed in a fetch-only scan");
  assert.equal(before.summary.browserUsed, false);
});

test("the fixed site scores much higher, with nothing critical or high", () => {
  assert.ok(after.score >= 90, `expected 90+, got ${after.score}`);
  assert.equal(after.summary.counts.critical, 0);
  assert.equal(after.summary.counts.high, 0);
});

test("the HTML report escapes evidence taken from the site", () => {
  const html = renderReport({
    ...before,
    issues: [{ ...before.issues[0], evidence: [{ detail: "<script>alert(1)</script>", url: "javascript:alert(1)" }] }],
  });
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(!html.includes('href="javascript:'));
});

test("private targets are refused unless you opt in", async () => {
  for (const url of ["http://127.0.0.1:4319/", "http://169.254.169.254/latest/meta-data/", "http://10.0.0.5/"]) {
    await assert.rejects(scanWebsite(url), (error) => error instanceof ScanBlockedError && error.reason === "private", url);
  }
});

test("the CLI exits 1 on the flawed site, 0 on the fixed one and 3 without --allow-private", async () => {
  const bin = fileURLToPath(new URL("./bin/looksclear.js", import.meta.resolve("@looksclear/engine/package.json")));
  const cli = async (version, args) => {
    const site = await startFixture({ version });
    try {
      // Run the CLI in a child process while this process keeps serving the fixture.
      return await new Promise((done) => {
        const child = spawn(process.execPath, [bin, site.url, ...args], { stdio: "ignore" });
        child.on("close", done);
      });
    } finally {
      await site.close();
    }
  };
  const gate = ["--allow-private", "--fail-under", "80", "--fail-on", "high"];
  assert.equal(await cli("before", gate), 1);
  assert.equal(await cli("after", gate), 0);
  assert.equal(await cli("after", []), 3);
  // --help needs no network at all.
  assert.equal(spawnSync(process.execPath, [bin, "--help"], { stdio: "ignore" }).status, 0);
});
