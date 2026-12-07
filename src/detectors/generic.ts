import type { Finding, Rule, Severity } from "../types";
import { findClaim, finding, snippetAround, type ScanContext } from "../engine/context";
import type { PageKind } from "../engine/page";

export type Detector = (ctx: ScanContext, rule: Rule) => Finding[] | Promise<Finding[]>;

/**
 * text.pattern — reusable detector driven entirely by rule params:
 *   patterns:  regex sources (case-insensitive)
 *   pageKinds: limit to pages of these kinds (default: all)
 *   audience:  only when questionnaire audience is one of these (default: any)
 *   absent:    regex sources; if any matches anywhere on the site, don't flag
 *   minMatches: minimum total matches (default 1)
 */
export const textPattern: Detector = (ctx, rule) => {
  const p = rule.detection.params ?? {};
  const patterns = ((p.patterns as string[]) ?? []).map((s) => new RegExp(s, "gi"));
  const kinds = p.pageKinds as PageKind[] | undefined;
  const audience = p.audience as string[] | undefined;
  const absent = ((p.absent as string[]) ?? []).map((s) => new RegExp(s, "i"));
  const minMatches = (p.minMatches as number) ?? 1;
  if (audience && ctx.q.audience && !audience.includes(ctx.q.audience)) return [];
  // Consumer-only rules: without a questionnaire answer, skip sites that look business-to-business.
  if (audience && !ctx.q.audience && !audience.includes("businesses") && ctx.signals.b2b) return [];
  if (absent.some((re) => re.test(ctx.allText))) return [];
  // Marketing-claim rules are about a business's own products; a news site's articles aren't claims.
  if (ctx.signals.publisher && !ctx.signals.commerce && ["consumer", "marketing"].includes(rule.category)) return [];

  const pages = kinds ? ctx.pages.filter((pg) => pg.kinds.some((k) => kinds.includes(k)) || (kinds.includes("other") && pg.kinds.length === 0)) : ctx.pages;
  const evidence: { url: string; snippet: string }[] = [];
  let total = 0;
  for (const page of pages) {
    // Legal and policy pages describe practices rather than make marketing claims.
    if (!kinds && page.kinds.some((k) => ["privacy", "cookies", "terms", "refund", "legal", "accessibility", "ai", "dmca", "community"].includes(k))) continue;
    // Job ads ("our benefits are the best in the industry") aren't claims about products.
    if (!kinds && ["consumer", "marketing"].includes(rule.category) && page.kinds.includes("careers")) continue;
    for (const re of patterns) {
      const m = findClaim(page.text, re);
      if (!m) continue;
      total += 1;
      if (evidence.length < 4 && !evidence.some((e) => e.url === page.finalUrl && e.snippet.toLowerCase().includes(m[0].toLowerCase()))) {
        const snip = snippetAround(page.text, new RegExp(re.source, "i"));
        if (snip) evidence.push({ url: page.finalUrl, snippet: snip });
      }
    }
  }
  if (total < minMatches) return [];
  return [
    finding(rule, evidence, {
      confidence: (p.confidence as number) ?? 0.7,
      ...(p.severity ? { severity: p.severity as Severity } : {}),
      ...(p.note ? { note: p.note as string } : {}),
    }),
  ];
};

/** header.missing — params.header is the lowercase header name. */
export const headerMissing: Detector = (ctx, rule) => {
  const header = String(rule.detection.params?.header ?? "").toLowerCase();
  const h = ctx.home.headers;
  if (header === "strict-transport-security") {
    if (ctx.target.protocol !== "https:" || ctx.isLocal || h[header]) return [];
    // Browsers force HTTPS for preloaded domains whatever the header says.
    if (ctx.hstsPreloaded) return [];
    if (ctx.hstsPreloaded === undefined) {
      return [finding(rule, [{ url: ctx.home.finalUrl, detail: `Response has no ${header} header.` }], { confidence: 0.5, note: "We couldn't check the browsers' HSTS preload list for this domain. If it's preloaded, this doesn't apply." })];
    }
  }
  if (header === "x-frame-options") {
    const csp = h["content-security-policy"] ?? "";
    if (h["x-frame-options"] || /frame-ancestors/i.test(csp)) return [];
    return [finding(rule, [{ url: ctx.home.finalUrl, detail: "Neither X-Frame-Options nor CSP frame-ancestors is set." }])];
  }
  if (header === "content-security-policy") {
    if (h["content-security-policy"]) {
      const csp = h["content-security-policy"];
      if (/script-src[^;]*'unsafe-eval'/i.test(csp) && /script-src[^;]*'unsafe-inline'/i.test(csp) && !/'nonce-|'strict-dynamic'/i.test(csp)) {
        return [finding(rule, [{ url: ctx.home.finalUrl, snippet: csp.slice(0, 200), detail: "CSP allows both 'unsafe-inline' and 'unsafe-eval' scripts, which removes most of its protection." }], { severity: "low", note: "A CSP is present but weak." })];
      }
      return [];
    }
    if (h["content-security-policy-report-only"]) {
      return [finding(rule, [{ url: ctx.home.finalUrl, detail: "Only Content-Security-Policy-Report-Only is set, which doesn't block anything." }], { severity: "low" })];
    }
  }
  if (h[header]) return [];
  // Meta-tag fallbacks count for CSP and referrer policy.
  if (header === "content-security-policy" && ctx.home.meta["content-security-policy"]) return [];
  if (header === "referrer-policy" && ctx.home.meta["referrer"]) return [];
  return [finding(rule, [{ url: ctx.home.finalUrl, detail: `Response has no ${header} header.` }])];
};

/** questionnaire.prompt — fires when rule.appliesWhen matches; used for things we can't see from outside. */
export const questionnairePrompt: Detector = (_ctx, rule) => [finding(rule, [{ detail: "Based on your questionnaire answers." }], { confidence: 0.6 })];
