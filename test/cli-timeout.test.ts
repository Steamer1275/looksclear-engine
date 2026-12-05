import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { startServer } from "./helpers";

const engineRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cliBundle = path.join(engineRoot, "dist", "cli-timeout.test.js");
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
  const { rm } = await import("node:fs/promises");
  await rm(cliBundle, { force: true });
});

afterEach(async () => {
  await closeServer?.();
  closeServer = undefined;
});

describe("CLI scan timeout", () => {
  it("exits with code 3 and a clear message when the server hangs", async () => {
    const site = await startServer((request, response) => {
      if (request.url === "/robots.txt") response.writeHead(404).end();
    });
    closeServer = site.close;

    const result = await new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
      const child = spawn(process.execPath, [cliBundle, site.url, "--allow-private", "--timeout", "1"], {
        cwd: engineRoot,
        env: process.env,
      });
      let stderr = "";
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk: string) => (stderr += chunk));
      child.once("error", reject);
      child.once("close", (code) => resolve({ code, stderr }));
    });

    expect(result.code).toBe(3);
    expect(result.stderr).toContain("The scan exceeded its time limit.");
  }, 8_000);
});
