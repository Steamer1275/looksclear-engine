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

// The CLI imports the public entry point instead of bundling a second copy of the engine.
const cliUsesPublicEntry = {
  name: "cli-uses-public-entry",
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^\.\/index(?:\.[cm]?[jt]s)?$/ }, (args) =>
      path.resolve(args.importer) === path.join(root, "src", "cli.ts") ? { path: "./index.js", external: true } : undefined,
    );
  },
};

await Promise.all([
  build({ ...common, entryPoints: [path.join(root, "src/index.ts")] }),
  build({
    ...common,
    entryPoints: [path.join(root, "src/cli.ts")],
    banner: { js: "#!/usr/bin/env node" },
    plugins: [cliUsesPublicEntry],
  }),
]);
await chmod(path.join(outdir, "cli.js"), 0o755);

// Resolve the compiler through the package's declared `bin` entry. TypeScript 7 still ships `bin/tsc` but no longer
// lists it in `exports`, so `require.resolve("typescript/bin/tsc")` fails there; `typescript/package.json` is
// resolvable in both 5.x and 7.x.
function resolveTsc() {
  const require = createRequire(import.meta.url);
  const manifestPath = require.resolve("typescript/package.json");
  const manifest = require(manifestPath);
  const bin = typeof manifest.bin === "string" ? manifest.bin : manifest.bin?.tsc;
  if (!bin) throw new Error(`typescript ${manifest.version} does not declare a tsc binary`);
  return path.join(path.dirname(manifestPath), bin);
}

execFileSync(process.execPath, [resolveTsc(), "-p", path.join(root, "tsconfig.build.json")], {
  stdio: "inherit",
});
execFileSync(process.execPath, [path.join(root, "scripts/rewrite-declarations.mjs"), outdir], {
  stdio: "inherit",
});
