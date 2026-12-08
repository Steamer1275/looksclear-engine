import { readFileSync } from "node:fs";
import { ALL_PACKS, scanWebsite } from "./index";
import type { Issue, JurisdictionFilter, RulePack, Severity } from "./types";

/** Read the version at run time so the CLI bundle does not embed the whole package manifest. */
function packageVersion(): string {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version?: unknown };
  return typeof manifest.version === "string" ? manifest.version : "unknown";
}

const HELP = `Usage: looksclear <url> [options]

Options:
  --json                         Print only the ScanResult as JSON
  --jurisdictions UK,EU,US       Jurisdictions to check (default: UK,EU,US)
  --packs core,ecommerce,...    Rule packs to allow (default: all)
  --browser                      Opt in to Playwright browser checks
  --ai                           Opt in to AI-assisted policy analysis
  --allow-private                Allow localhost/private targets (self-scan only)
  --timeout <seconds>            Overall scan cap (default: 120; 0 disables it)
  --fail-under <score>           Exit 1 when the score is below 0..100
  --fail-on <severity>           Exit 1 for this severity or higher
  --help                         Show this help
  --version                      Show the package version

Exit codes: 0 successful scan, 1 threshold failed (the reason is
printed to stderr), 2 usage error, 3 scan blocked or failed.`;

const severityRank: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1 };

class UsageError extends Error {}

function optionValue(args: string[], index: number, name: string): string {
  const value = args[index + 1];
  if (!value || value.startsWith("--")) throw new UsageError(`${name} requires a value`);
  return value;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log(HELP);
    return;
  }
  if (args.includes("--version")) {
    console.log(packageVersion());
    return;
  }

  let url: string | undefined;
  let jurisdictions: JurisdictionFilter[] = ["UK", "EU", "US"];
  let packs: RulePack[] = ALL_PACKS;
  let timeoutMs: number | undefined;
  let failUnder: number | undefined;
  let failOn: Severity | undefined;
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--json") json = true;
    else if (arg === "--browser" || arg === "--ai" || arg === "--allow-private") continue;
    else if (arg === "--jurisdictions") {
      const value = optionValue(args, i++, arg);
      const parsed = value.split(",").filter(Boolean);
      if (!parsed.length || parsed.some((item) => !["UK", "EU", "US"].includes(item))) {
        throw new UsageError("--jurisdictions must be a comma-separated list of UK, EU, and/or US");
      }
      jurisdictions = [...new Set(parsed as JurisdictionFilter[])];
    } else if (arg === "--timeout") {
      const value = optionValue(args, i++, arg);
      if (!/^\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(Number(value))) {
        throw new UsageError("--timeout must be a non-negative number of seconds");
      }
      timeoutMs = Number(value) * 1000;
    } else if (arg === "--packs") {
      const value = optionValue(args, i++, arg);
      const parsed = value.split(",").filter(Boolean);
      if (!parsed.length || parsed.some((item) => !ALL_PACKS.includes(item as RulePack))) {
        throw new UsageError(`--packs must contain known packs: ${ALL_PACKS.join(", ")}`);
      }
      packs = [...new Set(parsed as RulePack[])];
    } else if (arg === "--fail-under") {
      const value = optionValue(args, i++, arg);
      if (!/^\d+$/.test(value) || Number(value) > 100) throw new UsageError("--fail-under must be an integer from 0 to 100");
      failUnder = Number(value);
    } else if (arg === "--fail-on") {
      const value = optionValue(args, i++, arg);
      if (!["critical", "high", "medium", "low"].includes(value)) throw new UsageError("--fail-on must be critical, high, medium, or low");
      failOn = value as Severity;
    } else if (arg.startsWith("--")) {
      throw new UsageError(`Unknown option: ${arg}`);
    } else if (!url) {
      url = arg;
    } else {
      throw new UsageError(`Unexpected argument: ${arg}`);
    }
  }
  if (!url) throw new UsageError("A URL is required");

  const result = await scanWebsite(url, {
    jurisdictions,
    packs,
    browser: args.includes("--browser"),
    ai: args.includes("--ai"),
    allowPrivateTargets: args.includes("--allow-private"),
    timeoutMs,
    onProgress: ({ progress, stage }) => {
      if (!json) process.stderr.write(`  ${String(progress).padStart(3)}%  ${stage}\n`);
    },
  });

  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`\n${result.finalUrl}  score ${result.score}/100  (${result.summary.durationMs} ms, browser=${result.summary.browserUsed}, ai=${result.summary.aiUsed})`);
    console.log(`pages: ${result.summary.pagesScanned.map((page) => `${new URL(page.url).pathname}[${page.kinds.join(",")}]`).join(" ")}`);
    console.log(`vendors: ${result.summary.vendors.map((vendor) => vendor.name + (vendor.firedBeforeConsent ? "*" : "")).join(", ") || "none"}`);
    console.log(`packs: ${result.summary.packsRun.join(", ")}  rules checked: ${result.summary.rulesChecked}`);
    for (const category of result.categoryScores) {
      console.log(`  ${category.category.padEnd(14)} ${String(category.score).padStart(3)}  (${category.issues} issues / ${category.checked} checks)`);
    }
    for (const issue of result.issues) {
      console.log(`\n#${issue.rank} [${issue.severity.toUpperCase()}] ${issue.ruleId} ${issue.title} (${issue.confidenceLabel ?? "needs_review"})`);
      for (const evidence of issue.evidence.slice(0, 3)) {
        console.log(`     - ${[evidence.detail, evidence.snippet, evidence.url].filter(Boolean).join(" | ").slice(0, 200)}`);
      }
    }
    const unconfirmed = result.summary.unconfirmed ?? [];
    if (unconfirmed.length) {
      console.log(`\nunconfirmed checks (${unconfirmed.length}, not scored; summary.unconfirmed in --json):`);
      for (const check of unconfirmed) {
        console.log(`  ${check.ruleId} ${check.title}`);
        if (check.detail) console.log(`     - ${check.detail.slice(0, 200)}`);
        console.log(`     ${check.reason}`);
      }
    }
    if (result.summary.notes.length) console.log(`\nnotes:\n  ${result.summary.notes.join("\n  ")}`);
    console.log("\nAutomated risk assessment, not legal advice. Findings marked needs_review require manual verification.");
  }

  // Say which threshold failed. This goes to stderr so `--json` output stays parseable.
  const failures = thresholdFailures(result.score, result.issues, failUnder, failOn);
  for (const failure of failures) console.error(`Threshold failed: ${failure}`);
  if (failures.length) process.exitCode = 1;
}

function thresholdFailures(score: number, issues: Issue[], failUnder: number | undefined, failOn: Severity | undefined): string[] {
  const failures: string[] = [];
  if (failUnder !== undefined && score < failUnder) failures.push(`score ${score} is below --fail-under ${failUnder}`);
  if (failOn) {
    const matching = issues.filter((issue) => severityRank[issue.severity] >= severityRank[failOn]);
    if (matching.length) {
      const ids = [...new Set(matching.map((issue) => issue.ruleId))];
      const listed = ids.slice(0, 10).join(", ") + (ids.length > 10 ? `, and ${ids.length - 10} more` : "");
      const review = matching.filter((issue) => issue.confidenceLabel === "needs_review").length;
      failures.push(
        `${matching.length} finding${matching.length === 1 ? "" : "s"} at ${failOn} severity or higher (--fail-on ${failOn}): ${listed}` +
          (review ? `. ${review} of them ${review === 1 ? "is" : "are"} needs_review.` : ""),
      );
    }
  }
  return failures;
}

main().catch((error: unknown) => {
  if (error instanceof UsageError) {
    console.error(`Usage error: ${error.message}\n\n${HELP}`);
    process.exitCode = 2;
  } else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 3;
  }
});
