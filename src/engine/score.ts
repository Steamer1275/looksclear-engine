import { CATEGORIES } from "../rules";
import type { CategoryId, CategoryScore, Issue, Severity } from "../types";

/**
 * Scores are 0–100 where 100 means "no issues found by this scan" (lower risk).
 * They are not a measure of legal compliance.
 *
 * Overall: product of (1 − weight × confidence) per issue, capped so any open
 * critical issue keeps the score below 75 and any open high issue below 90.
 * "Needs human review" findings count at most as much as a low issue and never
 * trigger the caps, so a guess can't pull the score around.
 */
const OVERALL_WEIGHT: Record<Severity, number> = { critical: 0.15, high: 0.07, medium: 0.03, low: 0.01 };
const CATEGORY_WEIGHT: Record<Severity, number> = { critical: 0.45, high: 0.25, medium: 0.12, low: 0.05 };
export const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

type Scored = Pick<Issue, "severity" | "confidence"> & { confidenceLabel?: Issue["confidenceLabel"] };

function weight(table: Record<Severity, number>, i: Scored) {
  const w = i.confidenceLabel === "needs_review" ? Math.min(table[i.severity], table.low) : table[i.severity];
  return w * confidenceWeight(i.confidence);
}

export function overallScore(issues: Scored[]): number {
  let s = 1;
  for (const i of issues) s *= 1 - weight(OVERALL_WEIGHT, i);
  let score = Math.round(s * 100);
  const firm = issues.filter((i) => i.confidenceLabel !== "needs_review" && i.confidence >= 0.7);
  if (firm.some((i) => i.severity === "critical")) score = Math.min(score, 74);
  else if (firm.some((i) => i.severity === "high")) score = Math.min(score, 89);
  return Math.max(0, Math.min(100, score));
}

function confidenceWeight(c: number) {
  // Low-confidence "check this" findings count for less, but never nothing.
  return 0.4 + 0.6 * Math.max(0, Math.min(1, c));
}

export function categoryScores(issues: Issue[], checkedByCategory: Record<string, number>): CategoryScore[] {
  return CATEGORIES.map((c) => {
    const inCat = issues.filter((i) => i.category === c.id);
    let s = 1;
    for (const i of inCat) s *= 1 - weight(CATEGORY_WEIGHT, i);
    return { category: c.id as CategoryId, score: Math.round(s * 100), issues: inCat.length, checked: checkedByCategory[c.id] ?? 0 };
  }).filter((c) => c.checked > 0 || c.issues > 0);
}

export function rankIssues(issues: Issue[]): Issue[] {
  const catOrder = Object.fromEntries(CATEGORIES.map((c, i) => [c.id, i]));
  return [...issues]
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.confidence - a.confidence || catOrder[a.category] - catOrder[b.category])
    .map((i, idx) => ({ ...i, rank: idx + 1 }));
}
