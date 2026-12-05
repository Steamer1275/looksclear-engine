import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ABSENCE_CHECKS, BROWSER_ONLY } from "../src/engine";
import { RULES } from "../src/rules";
import type { LawRef, Rule } from "../src/types";
import { RULE_COVERAGE_MANIFEST } from "../test/rule-coverage.manifest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docsDir = path.join(root, "docs");
const fetchOnlyReview = new Set(["accessibility.form_labels", "accessibility.empty_controls", "cookies.session_replay"]);

interface RuleDocumentation {
  id: string;
  title: string;
  category: Rule["category"];
  severity: Rule["severity"];
  jurisdictions: Rule["jurisdictions"];
  packs: Rule["packs"];
  detectionMethod: Rule["detection"]["method"];
  detector: string;
  lawRefCount: number;
  fetchOnlyStatus: "runs" | "needs-review only" | "browser-only";
  coverageStatus: string;
  positiveTest: string | null;
  negativeTest: string | null;
  untestableOffline?: string;
  laws: LawRef[];
}

async function testFiles(directory: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return [];
  }
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await testFiles(full)));
    else if (entry.isFile() && /\.test\.tsx?$/.test(entry.name)) files.push(full);
  }
  return files;
}

function fetchStatus(rule: Rule): RuleDocumentation["fetchOnlyStatus"] {
  const detector = rule.detection.detector;
  if (rule.detection.method === "browser" || BROWSER_ONLY.has(detector)) return "browser-only";
  if (
    ABSENCE_CHECKS.has(detector) ||
    fetchOnlyReview.has(detector) ||
    rule.detection.method === "verified" ||
    rule.detection.method === "repo"
  ) return "needs-review only";
  return "runs";
}

const testPaths = await testFiles(path.join(root, "test"));
const tests = await Promise.all(testPaths.map((file) => readFile(file, "utf8")));
const testSuite = tests.join("\n");
const ruleIds = new Set(RULES.map((rule) => rule.id));
const manifestIds = new Set(Object.keys(RULE_COVERAGE_MANIFEST));
const missingIds = [...ruleIds].filter((id) => !manifestIds.has(id));
const extraIds = [...manifestIds].filter((id) => !ruleIds.has(id));
if (missingIds.length || extraIds.length) {
  throw new Error(`Rule coverage manifest mismatch. Missing: ${missingIds.join(", ") || "none"}; extra: ${extraIds.join(", ") || "none"}.`);
}
for (const [id, entry] of Object.entries(RULE_COVERAGE_MANIFEST)) {
  for (const testName of [entry.positive, entry.negative]) {
    if (testName && !testSuite.includes(testName)) {
      throw new Error(`Rule coverage manifest names missing test for ${id}: "${testName}".`);
    }
  }
}

function coverageStatus(positive: string | null, negative: string | null, reason?: string): string {
  if (reason) return `untestable offline (${reason})`;
  if (positive && negative) return "positive+negative";
  if (positive) return "positive only";
  if (negative) return "negative only";
  return "untested (testable)";
}

const rules: RuleDocumentation[] = RULES.map((rule) => {
  const coverage = RULE_COVERAGE_MANIFEST[rule.id as keyof typeof RULE_COVERAGE_MANIFEST];
  return {
    id: rule.id,
    title: rule.title,
    category: rule.category,
    severity: rule.severity,
    jurisdictions: rule.jurisdictions,
    packs: rule.packs,
    detectionMethod: rule.detection.method,
    detector: rule.detection.detector,
    lawRefCount: rule.laws.length,
    fetchOnlyStatus: fetchStatus(rule),
    coverageStatus: coverageStatus(coverage.positive, coverage.negative, coverage.untestableOffline),
    positiveTest: coverage.positive,
    negativeTest: coverage.negative,
    ...(coverage.untestableOffline ? { untestableOffline: coverage.untestableOffline } : {}),
    laws: rule.laws,
  };
});

const cell = (value: string) => value.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
const coveredTestable = rules.filter((rule) => !rule.untestableOffline && rule.positiveTest && rule.negativeTest).length;
const testableCount = rules.filter((rule) => !rule.untestableOffline).length;
const untestableCount = rules.length - testableCount;
const percent = (count: number, total: number) => `${(count / total * 100).toFixed(1)}%`;
const table = [
  "| ID | Title | Category | Severity | Jurisdictions | Packs | Detection method | Detector | Law refs | Fetch-only status | Positive test | Negative test | Untestable offline | Test coverage |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | ---: | --- | --- | --- | --- | --- |",
  ...rules.map((rule) =>
    `| ${cell(rule.id)} | ${cell(rule.title)} | ${cell(rule.category)} | ${cell(rule.severity)} | ${cell(rule.jurisdictions.join(", "))} | ${cell(rule.packs.join(", "))} | ${cell(rule.detectionMethod)} | ${cell(rule.detector)} | ${rule.lawRefCount} | ${cell(rule.fetchOnlyStatus)} | ${cell(rule.positiveTest ?? "—")} | ${cell(rule.negativeTest ?? "—")} | ${cell(rule.untestableOffline ?? "—")} | ${cell(rule.coverageStatus)} |`,
  ),
];
table.push(
  "",
  `Positive+negative coverage: ${coveredTestable}/${testableCount} testable rules (${percent(coveredTestable, testableCount)}); ${coveredTestable}/${rules.length} of all rules (${percent(coveredTestable, rules.length)}).`,
  `Offline exceptions: ${untestableCount}; testable rules without both tests: ${testableCount - coveredTestable}.`,
  "",
  "Fetch-only status is derived from the scan's no-browser behavior: browser-method rules and `BROWSER_ONLY` detectors are `browser-only`; `ABSENCE_CHECKS`, fetch-only detectors explicitly downgraded to `needs_review`, and verified/repository-only methods are `needs-review only`; other rules are `runs`.",
  "",
);

await mkdir(docsDir, { recursive: true });
await Promise.all([
  writeFile(path.join(docsDir, "rules.md"), `${table.join("\n")}`),
  writeFile(path.join(docsDir, "rule-coverage.json"), `${JSON.stringify(rules, null, 2)}\n`),
]);
console.log(
  `Wrote ${rules.length} rules: ${coveredTestable}/${testableCount} testable (${percent(coveredTestable, testableCount)}), ${coveredTestable}/${rules.length} overall (${percent(coveredTestable, rules.length)}).`,
);
