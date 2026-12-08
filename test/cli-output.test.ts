import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { ScanResult } from "../src/types";
import { fixtureHandler, startServer } from "./helpers";

const engineRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cliBundle = path.join(engineRoot, "dist", "cli-output.test.js");
let closeServer: (() => Promise<void>) | undefined;

beforeAll(async () => {
  await mkdir(path.dirname(cliBundle), { recursive: true });
  await build({
    entryPoints: [path.join(engineRoot, "src/cli.ts")],
    outfile: cliBundle,
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node22",
    packages: "external",
    banner: { js: "#!/usr/bin/env node" },
  });
});

afterAll(async () => {
  await rm(cliBundle, { force: true });
});

afterEach(async () => {
  await closeServer?.();
  closeServer = undefined;
});

async function serve(shop: "good-shop" | "bad-shop"): Promise<string> {
  const site = await startServer(fixtureHandler(shop));
  closeServer = site.close;
  return site.url;
}

function runCli(args: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliBundle, ...args], { cwd: engineRoot, env: process.env });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => (stdout += chunk));
    child.stderr.on("data", (chunk: string) => (stderr += chunk));
    child.once("error", reject);
    child.once("close", (code) => resolve({ code, stdout, stderr }));
  });
}

describe("CLI threshold and unconfirmed-check output", () => {
  it("says which thresholds failed and lists unconfirmed checks", async () => {
    const url = await serve("bad-shop");
    const { code, stdout, stderr } = await runCli([url, "--allow-private", "--fail-under", "100", "--fail-on", "high"]);

    expect(code).toBe(1);
    expect(stderr).toMatch(/^Threshold failed: score \d+ is below --fail-under 100$/m);
    expect(stderr).toMatch(/^Threshold failed: \d+ findings? at high severity or higher \(--fail-on high\): [A-Z]+-\d{3}/m);
    // The bad shop loads trackers, which a fetch-only scan can't confirm.
    expect(stdout).toMatch(/^unconfirmed checks \(\d+, not scored; summary\.unconfirmed in --json\):$/m);
    expect(stdout).toMatch(/^ {2}CKE-001 /m);
  }, 20_000);

  it("keeps --json output parseable and reports the failure on stderr", async () => {
    const url = await serve("bad-shop");
    const { code, stdout, stderr } = await runCli([url, "--allow-private", "--json", "--fail-under", "100"]);

    expect(code).toBe(1);
    const result = JSON.parse(stdout) as ScanResult;
    expect(result.score).toBeLessThan(100);
    expect(result.summary.unconfirmed?.some((check) => check.ruleId === "CKE-001")).toBe(true);
    expect(stderr.trim()).toBe(`Threshold failed: score ${result.score} is below --fail-under 100`);
  }, 20_000);

  it("prints no threshold message when every threshold passes", async () => {
    const url = await serve("good-shop");
    const { code, stdout, stderr } = await runCli([url, "--allow-private", "--json", "--fail-under", "0", "--fail-on", "critical"]);

    const result = JSON.parse(stdout) as ScanResult;
    expect(result.issues.some((issue) => issue.severity === "critical")).toBe(false);
    expect(code).toBe(0);
    expect(stderr).not.toContain("Threshold failed");
  }, 20_000);
});
