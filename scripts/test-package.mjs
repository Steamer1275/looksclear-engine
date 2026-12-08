// Pack the package, install the tarball into an empty project and check what a consumer gets:
// the published file list, ESM imports, TypeScript types, a real scan of a local page and the CLI.
// Usage: npm run test:package   (needs the npm registry or a warm npm cache for the runtime dependencies)
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Under `npm run`, npm_execpath points at npm's own CLI script, which avoids shell quoting on Windows.
const npmCommand = (args) =>
  process.env.npm_execpath?.endsWith(".js")
    ? [process.execPath, [process.env.npm_execpath, ...args], {}]
    : [process.platform === "win32" ? "npm.cmd" : "npm", args, { shell: process.platform === "win32" }];
const npm = (args, cwd) => {
  const [command, commandArgs, extra] = npmCommand(args);
  return execFileSync(command, commandArgs, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...extra });
};
// Like `npm`, but never throws, and returns stdout and stderr together so warnings can be checked.
const npmCapture = (args, cwd) => {
  const [command, commandArgs, extra] = npmCommand(args);
  const result = spawnSync(command, commandArgs, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...extra });
  return { status: result.status, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
};
// Async so the local test server in this process can answer while a child process scans it.
const run = (args, cwd) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk) => (stderr += chunk));
    child.once("error", reject);
    child.once("close", (status) => resolve({ status, stdout, stderr }));
  });
let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

const work = await mkdtemp(path.join(os.tmpdir(), "looksclear-package-"));
const server = createServer((request, response) => {
  if (request.url === "/robots.txt") {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  response.end('<!doctype html><html lang="en"><head><title>Smoke test shop</title><meta name="viewport" content="width=device-width"></head><body><h1>Smoke test</h1><a href="/privacy">Privacy</a></body></html>');
});

try {
  // 0. npm reads and checks package.json, including every `bin` path, before it runs `prepublishOnly` and the
  //    `prepack` build, so a bin target must exist in a clean checkout. Copy the repository's files without the
  //    ignored dist/ and node_modules/, dry-run a publish there against an unreachable registry (so this can never
  //    publish), and fail on any bin warning or auto-correction.
  const clean = path.join(work, "clean-checkout");
  const repoFiles = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter((file) => file && existsSync(path.join(root, file)));
  for (const file of repoFiles) {
    await mkdir(path.dirname(path.join(clean, file)), { recursive: true });
    await copyFile(path.join(root, file), path.join(clean, file));
  }
  const dryRun = npmCapture(["publish", "--dry-run", "--ignore-scripts", "--registry", "http://127.0.0.1:9/"], clean);
  const binWarnings = dryRun.output.split("\n").filter((line) => /No bin file found|auto-corrected|errors corrected|"bin\[/.test(line));
  if (binWarnings.length) console.error(binWarnings.join("\n"));
  check(!existsSync(path.join(clean, "dist")) && dryRun.status === 0 && binWarnings.length === 0, "publish dry run from a clean checkout (no dist/) gives no bin warnings or corrections");

  // 1. Build, then pack without lifecycle scripts so build output cannot mix with the JSON report.
  npm(["run", "build", "--silent"], root);
  const packed = JSON.parse(npm(["pack", "--json", "--ignore-scripts", "--pack-destination", work], root))[0];
  const files = packed.files.map((file) => file.path).sort();
  console.log(`packed ${packed.filename}: ${files.length} files, ${packed.size} bytes packed, ${packed.unpackedSize} bytes unpacked`);
  check(["dist/index.js", "dist/index.d.ts", "dist/cli.js", "bin/looksclear.js"].every((file) => files.includes(file)), "tarball contains the runtime entry, types, CLI and its launcher");
  check(["LICENSE", "README.md", "CHANGELOG.md", "SECURITY.md", "THIRD_PARTY_NOTICES.md", "package.json"].every((file) => files.includes(file)), "tarball contains licence and documentation files");
  check(!files.some((file) => /^(src|test|examples|scripts|docs|\.github)\/|\.env|\.tgz$|tsconfig/.test(file)), "tarball excludes source, tests, scripts, CI files and env files");

  // 2. Install into an empty ESM project.
  const consumer = path.join(work, "consumer");
  await mkdir(consumer);
  await writeFile(path.join(consumer, "package.json"), JSON.stringify({ name: "consumer", private: true, type: "module" }));
  npm(["install", "--no-audit", "--no-fund", "--ignore-scripts", path.join(work, packed.filename)], consumer);
  const installed = path.join(consumer, "node_modules", "@looksclear", "engine");
  check((await readdir(path.join(installed, "dist"))).includes("index.js"), "tarball installs");
  const installedBin = JSON.parse(await readFile(path.join(installed, "package.json"), "utf8")).bin?.looksclear;
  check(typeof installedBin === "string" && existsSync(path.join(installed, installedBin)), "installed package.json keeps the looksclear bin entry, and its file exists");
  check(existsSync(path.join(consumer, "node_modules", ".bin", process.platform === "win32" ? "looksclear.cmd" : "looksclear")), "npm install creates the looksclear executable in node_modules/.bin");

  // 3. Import the public API and run a scan against a local page.
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const target = `http://127.0.0.1:${server.address().port}/`;
  await writeFile(
    path.join(consumer, "smoke.mjs"),
    `import * as engine from "@looksclear/engine";
import manifest from "@looksclear/engine/package.json" with { type: "json" };
const out = { exports: Object.keys(engine).sort(), version: manifest.version };
out.blocked = await engine.scanWebsite(process.argv[2]).then(() => "scanned", (error) => error.name + ":" + error.reason);
out.gate = await engine.runScan({ url: "https://example.com", mode: "verified", questionnaire: {}, jurisdictions: ["UK"], allowedPacks: [], useBrowser: false, useAI: false }).then(() => "ran", (error) => error.name);
const result = await engine.scanWebsite(process.argv[2], { allowPrivateTargets: true, timeoutMs: 60000 });
out.score = result.score;
out.rulesChecked = result.summary.rulesChecked;
out.pages = result.summary.pagesScanned.length;
console.log(JSON.stringify(out));
`,
  );
  const smoke = await run(["smoke.mjs", target], consumer);
  if (smoke.status !== 0) console.error(smoke.stderr);
  const report = smoke.status === 0 ? JSON.parse(smoke.stdout.trim().split("\n").at(-1)) : null;
  const expected = ["scanWebsite", "runScan", "RULES", "RULES_BY_ID", "CATEGORIES", "DETECTORS", "ENGINE_VERSION", "defineRule", "defineDetector", "finding", "isPrivateAddress", "isLocalHostname", "normaliseTarget", "ALL_PACKS", "HttpClient", "ScanBlockedError", "BlockedTargetError", "InvalidUrlError", "ScanTimeoutError"];
  check(!!report && expected.every((name) => report.exports.includes(name)), `ESM import exposes the documented API (${report?.exports.length ?? 0} exports)`);
  check(report?.version === packed.version, "package.json subpath export resolves");
  check(report?.blocked === "ScanBlockedError:private", "private targets are refused by default");
  check(report?.gate === "TypeError", "verified mode is refused without ownershipVerified");
  check(typeof report?.score === "number" && report.score >= 0 && report.score <= 100 && report.rulesChecked > 0 && report.pages > 0, `scan of a local page completes (score ${report?.score}, ${report?.rulesChecked} rules, ${report?.pages} page)`);

  // 4. TypeScript consumers resolve the bundled declarations under NodeNext.
  await writeFile(
    path.join(consumer, "types.ts"),
    `import { scanWebsite, defineRule, type ScanResult, type ScanOptions } from "@looksclear/engine";
const run: (url: string) => Promise<ScanResult> = (url) => scanWebsite(url, { jurisdictions: ["UK"], timeoutMs: 1000 });
const mode: ScanOptions["mode"] = "passive";
const owned: ScanOptions["ownershipVerified"] = true;
export { run, mode, owned, defineRule };
`,
  );
  await writeFile(
    path.join(consumer, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: { module: "NodeNext", moduleResolution: "NodeNext", target: "ES2022", strict: true, noEmit: true, typeRoots: [path.join(root, "node_modules", "@types")], types: ["node"] },
      files: ["types.ts"],
    }),
  );
  const tsc = await run([path.join(root, "node_modules", "typescript", "bin", "tsc"), "-p", consumer], consumer);
  if (tsc.status !== 0) console.error(tsc.stdout, tsc.stderr);
  check(tsc.status === 0, "types compile for a NodeNext TypeScript consumer");

  // 5. CLI from the installed package: first through the npm-created executable, then through the bin file.
  const viaBin = npmCapture(["exec", "--no", "--", "looksclear", "--help"], consumer);
  check(viaBin.status === 0 && viaBin.output.includes("Usage: looksclear <url>"), "the installed looksclear command runs (npm exec looksclear --help)");
  const cli = path.join(installed, installedBin ?? "bin/looksclear.js");
  const runCli = (...args) => run([cli, ...args], consumer);
  const version = await runCli("--version");
  check(version.status === 0 && version.stdout.trim() === packed.version, `looksclear --version prints ${packed.version}`);
  const help = await runCli("--help");
  check(help.status === 0 && help.stdout.includes("Usage: looksclear <url>"), "looksclear --help exits 0");
  check((await runCli()).status === 2, "missing URL exits 2");
  check((await runCli("https://example.com", "--bogus")).status === 2, "unknown option exits 2");
  check((await runCli(target)).status === 3, "private target without --allow-private exits 3");
  const json = await runCli(target, "--allow-private", "--json", "--timeout", "60");
  let parsed = null;
  try {
    parsed = JSON.parse(json.stdout);
  } catch {
    /* reported below */
  }
  check(json.status === 0 && typeof parsed?.score === "number", "--json scan of a local page exits 0 with a ScanResult");
  check((await runCli(target, "--allow-private", "--fail-under", "100", "--timeout", "60")).status === (parsed?.score < 100 ? 1 : 0), "--fail-under sets exit code 1 when the score is below the threshold");
} finally {
  server.close();
  await rm(work, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} package check(s) failed` : "\nAll package checks passed");
process.exitCode = failures ? 1 : 0;
