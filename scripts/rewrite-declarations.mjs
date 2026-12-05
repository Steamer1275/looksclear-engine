import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const moduleSpecifierPattern = /(\bfrom\s*|\bimport\s*\(\s*)(["'])(\.\.?\/[^"']+)\2/g;

async function isFile(filePath) {
  try {
    return (await stat(filePath)).isFile();
  } catch {
    return false;
  }
}

async function declarationSpecifier(filePath, specifier) {
  if (specifier.endsWith(".js")) return specifier;

  const target = path.resolve(path.dirname(filePath), specifier);
  if (await isFile(`${target}.d.ts`)) return `${specifier}.js`;
  if (await isFile(path.join(target, "index.d.ts"))) return `${specifier}/index.js`;

  throw new Error(`Cannot resolve relative declaration specifier "${specifier}" in ${filePath}`);
}

async function rewriteFile(filePath) {
  const source = await readFile(filePath, "utf8");
  const matches = [...source.matchAll(moduleSpecifierPattern)];
  const replacements = new Map();

  for (const match of matches) {
    const specifier = match[3];
    if (!replacements.has(specifier)) {
      replacements.set(specifier, await declarationSpecifier(filePath, specifier));
    }
  }

  const updated = source.replace(moduleSpecifierPattern, (match, prefix, quote, specifier) => {
    return `${prefix}${quote}${replacements.get(specifier)}${quote}`;
  });
  if (updated !== source) await writeFile(filePath, updated);
}

async function rewriteTree(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await rewriteTree(filePath);
    } else if (entry.isFile() && entry.name.endsWith(".d.ts")) {
      await rewriteFile(filePath);
    }
  }
}

const root = process.argv[2];
if (!root) {
  console.error("Usage: node rewrite-declarations.mjs <dist-directory>");
  process.exitCode = 1;
} else {
  try {
    await rewriteTree(path.resolve(root));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
