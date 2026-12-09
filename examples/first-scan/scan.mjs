// Scan the local demo fixture with @looksclear/engine and write a JSON and HTML report.
//
//   npm run scan           scan the "before" site (deliberate problems)
//   npm run scan:after     scan the "after" site (the same shop with the problems fixed)
import { mkdir, writeFile } from "node:fs/promises";
import { scanWebsite } from "@looksclear/engine";
import { startFixture } from "./fixture/server.mjs";
import { renderReport } from "./lib/render-report.mjs";

const version = process.argv.includes("--after") ? "after" : "before";
const site = await startFixture({ version });
console.log(`Fixture "${version}" is running at ${site.url}\n`);

let result;
try {
  result = await scanWebsite(site.url, {
    // The fixture runs on 127.0.0.1. Private targets are refused unless you opt in, and you should only
    // opt in for a server you run yourself.
    allowPrivateTargets: true,
    onProgress: ({ progress, stage }) => console.log(`  ${String(progress).padStart(3)}%  ${stage}`),
  });
} finally {
  await site.close();
}

const { counts } = result.summary;
console.log(`\nScore: ${result.score}/100`);
console.log(`Findings: ${counts.critical} critical, ${counts.high} high, ${counts.medium} medium, ${counts.low} low`);
console.log(`Rules checked: ${result.summary.rulesChecked}, pages read: ${result.summary.pagesScanned.length}, took ${result.summary.durationMs} ms\n`);

for (const issue of result.issues.slice(0, 10)) {
  console.log(`#${issue.rank} [${issue.severity}] ${issue.ruleId}  ${issue.title}  (${issue.confidenceLabel ?? "needs_review"})`);
  const evidence = issue.evidence[0];
  if (evidence) console.log(`     evidence: ${[evidence.detail, evidence.snippet].filter(Boolean).join(" | ").slice(0, 160)}`);
  console.log(`     fix: ${issue.fix.summary}`);
}
if (result.issues.length > 10) console.log(`\n...and ${result.issues.length - 10} more in the report.`);

await mkdir(new URL("./reports/", import.meta.url), { recursive: true });
const json = new URL(`./reports/${version}.json`, import.meta.url);
const html = new URL(`./reports/${version}.html`, import.meta.url);
await writeFile(json, JSON.stringify(result, null, 2));
await writeFile(html, renderReport(result, { title: `Kettle & Leaf demo (${version})` }));
console.log(`\nWrote reports/${version}.json and reports/${version}.html`);
