import { chmod, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outdir = path.join(root, "dist");

await mkdir(outdir, { recursive: true });
const common = {
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node22",
  packages: "external",
  sourcemap: false,
  outdir,
};

await Promise.all([
  build({ ...common, entryPoints: [path.join(root, "src/index.ts")] }),
  build({
    ...common,
    entryPoints: [path.join(root, "src/cli.ts")],
    banner: { js: "#!/usr/bin/env node" },
  }),
]);
await chmod(path.join(outdir, "cli.js"), 0o755);
execFileSync(process.execPath, [createRequire(import.meta.url).resolve("typescript/bin/tsc"), "-p", path.join(root, "tsconfig.build.json")], {
  stdio: "inherit",
});
execFileSync(process.execPath, [path.join(root, "scripts/rewrite-declarations.mjs"), outdir], {
  stdio: "inherit",
});
