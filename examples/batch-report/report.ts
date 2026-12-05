import { writeFile } from "node:fs/promises";
import { ScanBlockedError, scanWebsite, type ScanWebsiteOptions } from "../../src";

export async function writeBatchReport(urls: string[], output: string, delayMs = 1000, options: ScanWebsiteOptions = {}) {
  const rows: { url: string; score?: number; topIssues: string; needsReview: number; status: string }[] = [];
  for (const [index, url] of urls.entries()) {
    if (index && delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    try {
      const result = await scanWebsite(url, options);
      rows.push({
        url,
        score: result.score,
        topIssues: result.issues.slice(0, 3).map((issue) => issue.ruleId).join("; "),
        needsReview: result.issues.filter((issue) => issue.confidenceLabel === "needs_review").length,
        status: "scanned",
      });
    } catch (error) {
      if (error instanceof ScanBlockedError) rows.push({ url, topIssues: "", needsReview: 0, status: `blocked: ${error.reason}` });
      else rows.push({ url, topIssues: "", needsReview: 0, status: `error: ${error instanceof Error ? error.message : String(error)}` });
    }
  }
  const markdown = ["| URL | Score | Top issues | Needs review | Status |", "| --- | ---: | --- | ---: | --- |",
    ...rows.map((row) => `| ${row.url} | ${row.score ?? "—"} | ${row.topIssues} | ${row.needsReview} | ${row.status} |`)].join("\n");
  const csv = ["url,score,top_issues,needs_review,status",
    ...rows.map((row) => [row.url, row.score ?? "", `"${row.topIssues.replaceAll('"', '""')}"`, row.needsReview, `"${row.status.replaceAll('"', '""')}"`].join(","))].join("\n");
  await writeFile(`${output}.md`, `${markdown}\n`);
  await writeFile(`${output}.csv`, `${csv}\n`);
  return rows;
}
