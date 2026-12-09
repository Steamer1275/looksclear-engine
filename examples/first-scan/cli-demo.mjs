// Run the real `looksclear` command (installed with @looksclear/engine) against both fixture versions,
// with the same thresholds a CI job would use, and show the exit codes.
//
//   npm run cli
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { startFixture } from "./fixture/server.mjs";

// The installed package's own bin script, so this runs exactly what `npx looksclear` runs.
const bin = fileURLToPath(new URL("./bin/looksclear.js", import.meta.resolve("@looksclear/engine/package.json")));
const thresholds = ["--fail-under", "80", "--fail-on", "high"];

function run(args) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [bin, ...args], { stdio: "inherit" });
    child.on("error", fail);
    child.on("close", (code) => done(code));
  });
}

const meaning = { 0: "passed", 1: "failed the thresholds", 2: "usage error", 3: "scan blocked or failed" };

for (const version of ["before", "after"]) {
  const site = await startFixture({ version });
  const args = [site.url, "--allow-private", ...thresholds];
  console.log(`\n=== looksclear ${args.join(" ")}   (fixture: ${version})\n`);
  try {
    const code = await run(args);
    console.log(`\n=== exit code ${code}: ${meaning[code] ?? "unexpected"}`);
  } finally {
    await site.close();
  }
}

// Without --allow-private the CLI refuses a local address, which is what you want on a shared server.
const site = await startFixture({ version: "after" });
console.log(`\n=== looksclear ${site.url}   (no --allow-private)\n`);
try {
  const code = await run([site.url]);
  console.log(`\n=== exit code ${code}: ${meaning[code] ?? "unexpected"}`);
} finally {
  await site.close();
}
