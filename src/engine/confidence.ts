import type { CategoryId, ConfidenceLabel, DetectionMethod, Issue, Rule, RulePack } from "../types";

/** Categories whose findings usually turn on facts about the business we can't see. */
const CONTEXT_CATEGORIES = new Set<CategoryId>(["children", "health", "payments", "ip", "platform", "employment"]);
/** Passive detectors that read raw responses directly (headers, files, TLS), not wording. */
const OBSERVED_DETECTORS = /^(header\.|dns\.|security\.(http|tls|cookie_flags|mixed_content|exposed_files|source_maps|security_txt|debug_exposed|version_disclosure|public_buckets))/;

export const CONFIDENCE_LABEL: Record<ConfidenceLabel, { label: string; explain: string }> = {
  proven: { label: "Proven", explain: "Directly observed: we saw this happen in a browser or in the site's responses." },
  likely: { label: "Likely", explain: "Based on reading your pages or documents. The evidence is quoted so you can check it." },
  needs_review: { label: "Needs human review", explain: "Depends on facts about your business we can't see from outside. Check whether it applies." },
};

export function confidenceLabel(i: { method: DetectionMethod; confidence: number; category: CategoryId; detector?: string }): ConfidenceLabel {
  if (i.confidence < 0.6 || i.method === "questionnaire") return "needs_review";
  if (i.method === "browser" || i.method === "dns" || i.method === "verified") return "proven";
  if (i.method === "passive" && i.detector && OBSERVED_DETECTORS.test(i.detector)) return "proven";
  if (CONTEXT_CATEGORIES.has(i.category)) return "needs_review";
  return "likely";
}

/** Label for a stored issue, falling back for scans saved before labels existed. */
export function confidenceLabelOf(i: Pick<Issue, "method" | "confidence" | "category" | "confidenceLabel">): ConfidenceLabel {
  return i.confidenceLabel ?? confidenceLabel(i);
}

const PACK_REASON: Record<RulePack, string> = {
  core: "it applies to any public website",
  ecommerce: "the site appears to sell online (prices, a basket or checkout were found)",
  subscriptions: "the site appears to offer subscriptions or recurring billing",
  ai: "the site appears to use AI features or AI vendors",
  ugc: "visitors appear to be able to post or upload content",
  employment: "the site advertises jobs",
  kids: "the site appears to be aimed at or used by children",
  health: "the site appears to offer health services or handle health information",
  finance: "the site appears to offer financial products or credit",
};

export function appliesBecause(rule: Rule, packsRun: Set<RulePack>, jurisdictions: string[], answered: boolean): string {
  const pack = rule.packs.find((p) => p !== "core" && packsRun.has(p)) ?? "core";
  const where = rule.jurisdictions.filter((j) => jurisdictions.includes(j === "US-STATE" ? "US" : j)).map((j) => (j === "US-STATE" ? "US state" : j));
  const law = rule.laws[0]?.name;
  const parts = [`This check runs because ${PACK_REASON[pack]}`];
  if (answered && rule.detection.appliesWhen) parts.push("and because of your answers about the product");
  let out = parts.join(" ") + ".";
  if (where.length) out += ` It covers ${where.join(", ")} rules you selected${law ? `, mainly ${law}` : ""}.`;
  return out;
}
