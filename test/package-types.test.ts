import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const rewriter = fileURLToPath(new URL("../scripts/rewrite-declarations.mjs", import.meta.url));

describe("declaration module specifiers", () => {
  it("rewrites relative declarations and leaves bare and .js specifiers alone", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "engine-declarations-"));
    const dist = path.join(root, "dist");

    try {
      await mkdir(path.join(dist, "rules"), { recursive: true });
      await mkdir(path.join(dist, "nested", "api"), { recursive: true });
      await writeFile(
        path.join(dist, "index.d.ts"),
        [
          'import type { Result } from "./types";',
          'export * from "./rules";',
          'export type Api = import("./nested/api").Api;',
          'export type Already = import("./already.js").Api;',
          'import type { ZodType } from "zod";',
        ].join("\n"),
      );
      await writeFile(path.join(dist, "types.d.ts"), "export interface Result {}");
      await writeFile(path.join(dist, "rules", "index.d.ts"), "export type Rule = string;");
      await writeFile(path.join(dist, "nested", "api", "index.d.ts"), "export interface Api {}");

      execFileSync(process.execPath, [rewriter, dist]);
      const output = await readFile(path.join(dist, "index.d.ts"), "utf8");

      expect(output).toContain('from "./types.js"');
      expect(output).toContain('from "./rules/index.js"');
      expect(output).toContain('import("./nested/api/index.js")');
      expect(output).toContain('import("./already.js")');
      expect(output).toContain('from "zod"');
      const relativeSpecifiers = [...output.matchAll(/(?:from\s*|import\s*\(\s*)(["'])(\.\.?\/[^"']+)\1/g)];
      expect(relativeSpecifiers.every((match) => match[2].endsWith(".js"))).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("fails with the declaration file and specifier when no target exists", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "engine-declarations-"));
    const dist = path.join(root, "dist");

    try {
      await mkdir(dist, { recursive: true });
      await writeFile(path.join(dist, "index.d.ts"), 'export * from "./missing";');

      let output = "";
      try {
        execFileSync(process.execPath, [rewriter, dist], { stdio: "pipe" });
      } catch (error) {
        const processError = error as NodeJS.ErrnoException & { stderr?: Buffer };
        output = `${processError.message}\n${processError.stderr?.toString() ?? ""}`;
      }
      expect(output).toContain("index.d.ts");
      expect(output).toContain("./missing");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
