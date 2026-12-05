import type { ConsentStateResult, DetectedVendor, Evidence, Finding, Questionnaire, Rule, ScanOptions } from "../types";
import type { BrowserHomeResult } from "./browser";
import type { EmailDnsInfo, TlsInfo } from "./dnstls";
import type { HttpClient } from "./net";
import type { PageKind, PageSnapshot } from "./page";
import type { Robots } from "./robots";

export interface PolicyDoc {
  url: string;
  text: string;
  textLower: string;
  lastUpdated: Date | null;
}

export interface Asset {
  url: string;
  kind: "js" | "css" | "map";
  status: number;
  content: string;
}

export interface PolicyAnalysis {
  source: "ai" | "heuristic";
  elements: Record<string, { present: boolean; quote?: string }>;
  lastUpdated: string | null;
  isGenericTemplate: boolean;
  templateReasons: string[];
  namedThirdParties: string[];
}

export interface Signals {
  commerce: boolean;
  subscriptions: boolean;
  accounts: boolean;
  ai: boolean;
  ugc: boolean;
  /** User content only shows up as a link to a forum we didn't scan, so its rules may live there. */
  ugcElsewhere?: boolean;
  kids: boolean;
  health: boolean;
  finance: boolean;
  careers: boolean;
  physicalGoods: boolean;
  ukBusiness: boolean;
  /** Looks like a business-to-business product (demos, sales team, per-seat pricing). */
  b2b: boolean;
  appLinks: string[];
  /** News or magazine site: article text isn't the site's own offer. */
  publisher?: boolean;
  /** Government, NHS or other public-sector domain (not a company). */
  publicSector?: boolean;
}

export interface ScanContext {
  options: ScanOptions;
  q: Questionnaire;
  target: URL;
  origin: string;
  hostname: string;
  domain: string;
  isLocal: boolean;
  /** Viewport meta tag served to a phone, when the desktop page has none. */
  mobileViewport?: string;
  /** On the browsers' HSTS preload list; undefined if we couldn't check. */
  hstsPreloaded?: boolean;
  http: HttpClient;
  robots: Robots;
  home: PageSnapshot;
  pages: PageSnapshot[];
  /** First discovered link URL per page kind, across all fetched pages. */
  linkedKinds: Map<PageKind, { url: string; fromHome: boolean; status?: number }>;
  brokenLinks: { url: string; status: number; kind: PageKind }[];
  tls: TlsInfo | null;
  httpRedirect: { checked: boolean; redirectsToHttps: boolean; status?: number; servesHttp: boolean };
  emailDns: EmailDnsInfo | null;
  assets: Asset[];
  vendors: DetectedVendor[];
  browser: BrowserHomeResult | null;
  /** Cookie-consent journey (accept / reject / customise / reload); empty when not run. */
  consentStates: ConsentStateResult[];
  securityTxt: { checked: boolean; found: boolean; url?: string; contact?: string; expires?: string };
  policies: Partial<Record<"privacy" | "cookies" | "terms" | "refund" | "accessibility" | "shipping" | "ai", PolicyDoc>>;
  policyAnalysis: PolicyAnalysis | null;
  /** Lowercased text of every page. */
  allText: string;
  /** Lowercased text of pages that market or sell (home, pricing, product, checkout, other). */
  marketingText: string;
  signals: Signals;
  technologies: { name: string; version?: string }[];
  /** Findings from the first detector pass, for detectors that depend on others. */
  priorFindings: Finding[];
  notes: string[];
}

export function pageOfKind(ctx: ScanContext, kind: PageKind): PageSnapshot | undefined {
  return ctx.pages.find((p) => p.kinds.includes(kind));
}

export function hasLinkOrPage(ctx: ScanContext, kind: PageKind): boolean {
  return ctx.linkedKinds.has(kind) || !!pageOfKind(ctx, kind);
}

const QUOTES = `'"‘’“”«»`;

/**
 * First match of `re` that isn't an example being quoted ('like this') or negated
 * ("we don't …"). Compliance pages, docs and guides quote the phrases we look for;
 * real claims are rarely in quotes.
 */
export function findClaim(text: string, re: RegExp, opts: { allowNegated?: boolean } = {}): RegExpExecArray | null {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
  for (let m = g.exec(text); m; m = g.exec(text)) {
    const before = text.slice(Math.max(0, m.index - 2), m.index);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 2);
    const quoted = [...before].some((c) => QUOTES.includes(c)) && [...after].some((c) => QUOTES.includes(c) || c === "," || c === ")");
    const prev = before.slice(-1);
    const startQuote = prev !== "" && QUOTES.includes(prev);
    if (quoted || startQuote) continue;
    if (!opts.allowNegated) {
      const sentenceStart = Math.max(text.lastIndexOf(".", m.index), text.lastIndexOf("!", m.index), text.lastIndexOf("?", m.index)) + 1;
      const lead = text.slice(Math.max(sentenceStart, m.index - 120), m.index).toLowerCase();
      if (/\b(don'?t|do not|does not|doesn'?t|never|nothing in|not|no)\b[^.]{0,60}$/.test(lead) && /\b(exclude|limit|use|make|claim|sell|share|charge|add)\b/.test(lead + m[0].toLowerCase())) continue;
    }
    if (m[0].length === 0) g.lastIndex++;
    return m;
  }
  return null;
}

/** Short snippet around the first (unquoted, non-negated) match of `re` in `text`. */
export function snippetAround(text: string, re: RegExp, radius = 70): string | undefined {
  const m = findClaim(text, re);
  if (!m) return undefined;
  const start = Math.max(0, m.index - radius);
  const end = Math.min(text.length, m.index + m[0].length + radius);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}

export function finding(rule: Rule, evidence: Evidence[], extra: Partial<Omit<Finding, "ruleId" | "evidence">> = {}): Finding {
  return { ruleId: rule.id, evidence: evidence.slice(0, 8), ...extra };
}

export function anyMatch(text: string, patterns: RegExp[]): boolean {
  return patterns.some((p) => p.test(text));
}

export function inJurisdiction(ctx: ScanContext, j: "UK" | "EU" | "US"): boolean {
  return ctx.options.jurisdictions.includes(j);
}
