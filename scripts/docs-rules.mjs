// Regenerate docs/rules.md and docs/rule-coverage.json from the rule library and test manifest.
// Usage: npm run docs:rules
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// The generator finds the repository root from its own location, so the bundle must sit one folder below it.
const outfile = path.join(root, "dist", ".gen-rule-docs.mjs");

await build({
  entryPoints: [path.join(root, "scripts", "gen-rule-docs.ts")],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  packages: "external",
  logLevel: "warning",
});
try {
  await import(pathToFileURL(outfile).href);
} finally {
  await rm(outfile, { force: true });
}
