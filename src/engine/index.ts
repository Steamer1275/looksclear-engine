import { createRequire } from "node:module";
import { analysePolicyHeuristic, analysePolicyWithAI, aiAvailable, findPolicyDate } from "../ai/policy";
import { DETECTORS, SECOND_PASS, type Detector } from "../detectors";
import { RULES } from "../rules";
import { PREMIUM_PACKS, type DetectedVendor, type Finding, type Issue, type Rule, type RulePack, type ScanOptions, type ScanResult, type UnconfirmedCheck } from "../types";
import { VENDORS, vendorForUrl } from "../vendors";
import { BrowserSession, bounded, type BrowserHomeResult, type RawConsentState } from "./browser";
import { appliesBecause, confidenceLabel } from "./confidence";
import { ENGINE_VERSION } from "../version";
import { analyseConsentJourney } from "./consent";
import { observedBehaviour } from "./observed";
import type { Asset, PolicyDoc, ScanContext, Signals } from "./context";
import { inspectEmailDns, inspectTls } from "./dnstls";
import { hstsPreloaded } from "./hsts";
import { BlockedTargetError, HttpClient, MOBILE_USER_AGENT, ScanTimeoutError, isLocalHostname, normaliseTarget, registrableDomain, sameSite } from "./net";
import { classifyLink, parsePage, type PageKind, type PageSnapshot } from "./page";
import { isAllowed, parseRobots } from "./robots";
import { categoryScores, overallScore, rankIssues } from "./score";

export class ScanBlockedError extends Error {
  constructor(
    message: string,
    public readonly reason: "robots" | "private" | "unreachable" | "optout" | "bot_protection",
  ) {
    super(message);
    this.name = "ScanBlockedError";
  }
}

class PluginRuleTimeoutError extends Error {
  constructor(ruleId: string, detector: string, timeoutMs: number) {
    super(`Custom rule "${ruleId}" using detector "${detector}" exceeded ${timeoutMs} ms and was skipped.`);
    this.name = "PluginRuleTimeoutError";
  }
}

/** True when a response is a bot-protection challenge or block page rather than the site. */
export function isBotChallenge(status: number, headers: Record<string, string | string[] | undefined>, body: string): boolean {
  const h = (k: string) => String(headers[k] ?? "");
  const head = body.slice(0, 20_000);
  if (status === 200) {
    if (Buffer.byteLength(body, "utf8") >= 16 * 1024) return false;
    if (!/_incapsula_resource|cf-chl-|cf_chl_opt|captcha-delivery\.com|px-captcha|errors\.edgesuite\.net|akamai(?:ghost|bot)\b/i.test(body)) return false;
    // As in the HTML tokenizer, a tag name ends at whitespace, "/" or ">": `</script >`, `</SCRIPT>` and
    // `</script foo>` all close a script, while `<script-data>` and `</scripts>` are other tags.
    const visibleText = body
      .replace(/<script(?:[\t\n\f\r /][^>]*)?>[\s\S]*?<\/script(?:[\t\n\f\r /][^>]*)?>/gi, " ")
      .replace(/<style(?:[\t\n\f\r /][^>]*)?>[\s\S]*?<\/style(?:[\t\n\f\r /][^>]*)?>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]*>/g, " ")
      .replace(/&(?:#\d+|#x[\da-f]+|[a-z][\w-]*);/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    return visibleText.length < 300;
  }
  if (![401, 403, 429, 503].includes(status)) return false;
  if (/challenge|block/i.test(h("cf-mitigated")) || h("x-datadome") || h("x-px-block")) return true;
  return /<title>\s*(just a moment|attention required|access denied|(?:sorry, )?you(?:'|&#39;|’)?ve been blocked|you have been blocked|pardon our interruption|request blocked|are you a robot)|cf-chl-|challenge-platform|captcha-delivery\.com|_incapsula_resource|px-captcha|perimeterx|ak_bmsc|errors\.edgesuite\.net/i.test(head);
}

const KIND_PRIORITY: PageKind[] = [
  "privacy",
  "cookies",
  "terms",
  "refund",
  "pricing",
  "contact",
  "about",
  "accessibility",
  "shipping",
  "signup",
  "checkout",
  "legal",
  "ai",
  "careers",
  "community",
  "dmca",
  "deletion",
  "security",
  "modern_slavery",
  "reviews",
  "product",
];

const POLICY_KINDS = ["privacy", "cookies", "terms", "refund", "accessibility", "shipping", "ai"] as const;

let axeSourceCache: string | null | undefined;
function axeSource(): string | null {
  if (axeSourceCache !== undefined) return axeSourceCache;
  try {
    const req = createRequire(import.meta.url);
    axeSourceCache = (req("axe-core") as { source: string }).source;
  } catch {
    axeSourceCache = null;
  }
  return axeSourceCache;
}

function ruleApplies(rule: Rule, packs: Set<RulePack>, opts: ScanOptions, q: ScanOptions["questionnaire"], detectors: Record<string, Detector>): boolean {
  if (!rule.packs.some((p) => packs.has(p))) return false;
  const juris = new Set(opts.jurisdictions);
  if (!rule.jurisdictions.some((j) => juris.has(j === "US-STATE" ? "US" : (j as "UK" | "EU" | "US")))) return false;
  if (rule.detection.method === "repo") return false;
  if (rule.detection.method === "verified" && opts.mode !== "verified") return false;
  const w = rule.detection.appliesWhen;
  if (w?.all && !w.all.every((k) => !!q[k])) return false;
  if (w?.any && !w.any.some((k) => !!q[k])) return false;
  return !!detectors[rule.detection.detector];
}

function pluginRegistries(opts: ScanOptions): { rules: Rule[]; detectors: Record<string, Detector> } {
  const extraRules = opts.extraRules ?? [];
  const extraDetectors = opts.extraDetectors ?? {};
  const builtInIds = new Set(RULES.map((rule) => rule.id));
  const customIds = new Set<string>();
  const builtInDetectors = new Set(Object.keys(DETECTORS));

  for (const detector of Object.keys(extraDetectors)) {
    if (builtInDetectors.has(detector)) throw new TypeError(`Custom detector "${detector}" collides with a built-in detector`);
  }
  for (const rule of extraRules) {
    if (builtInIds.has(rule.id)) throw new TypeError(`Custom rule ID "${rule.id}" collides with a built-in rule`);
    if (customIds.has(rule.id)) throw new TypeError(`Duplicate custom rule ID "${rule.id}"`);
    customIds.add(rule.id);
  }

  const detectors = { ...DETECTORS, ...extraDetectors };
  for (const rule of extraRules) {
    if (!detectors[rule.detection.detector]) {
      throw new TypeError(`Custom rule "${rule.id}" references unknown detector "${rule.detection.detector}"`);
    }
  }
  return { rules: [...RULES, ...extraRules], detectors };
}

export function detectVendors(pages: PageSnapshot[], browser: BrowserHomeResult | null, origin: string): DetectedVendor[] {
  const out = new Map<string, DetectedVendor>();
  const add = (id: string, evidence: string, fired = false) => {
    const def = VENDORS.find((v) => v.id === id)!;
    const cur = out.get(id) ?? { id, name: def.name, category: def.category, policyAliases: def.policyAliases, evidence: [], firedBeforeConsent: false };
    if (cur.evidence.length < 3 && !cur.evidence.includes(evidence)) cur.evidence.push(evidence);
    if (fired) cur.firedBeforeConsent = true;
    out.set(id, cur);
  };
  for (const p of pages) {
    for (const s of p.scripts) {
      // Scripts parked as text/plain (consent-gated) still count as present, but not as "executable".
      const gated = s.type === "text/plain" || "data-cookieconsent" in s.attrs || "data-category" in s.attrs || "data-cookiecategory" in s.attrs;
      if (s.src) {
        const v = vendorForUrl(s.src);
        if (v && !sameSite(s.src, origin)) add(v.id, gated ? `inline-gated:${s.src}` : s.src);
      } else if (s.inline && !/ld\+json|application\/json/i.test(s.type ?? "")) {
        for (const v of VENDORS) if (v.inline?.some((re) => re.test(s.inline!))) add(v.id, gated ? "inline-gated:inline script" : `inline script on ${p.finalUrl}`);
        for (const m of s.inline.matchAll(/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s"'`)]*/gi)) {
          const v = vendorForUrl(m[0]);
          // Profile links in page data (youtube.com/user/…) aren't embedded players.
          if (v?.category === "video" && !/\/(embed|player|iframe_api|s\/player)|player\.|\/video\/|\.mp4/i.test(m[0])) continue;
          // Same for review profile pages (trustpilot.com/review/…): a link in page data isn't a widget.
          if (v?.category === "reviews" && !/\.js\b|widget|embed|sdk|pixel|plugins|bootstrap|\/tr\b|\/tr\?/i.test(m[0])) continue;
          if (v && !sameSite(m[0], origin)) add(v.id, gated ? `inline-gated:${m[0].slice(0, 120)}` : m[0].slice(0, 120));
        }
      }
    }
    for (const u of [...p.iframes, ...p.stylesheets, ...p.images.map((i) => i.src)]) {
      const v = vendorForUrl(u);
      if (v && !sameSite(u, origin)) add(v.id, u.slice(0, 160));
    }
    for (const l of p.links) {
      // Hosted checkouts linked from the page (buy.stripe.com, paypal.me) signal payments.
      if (/buy\.stripe\.com|checkout\.stripe\.com|paypal\.(com|me)\/|gumroad\.com\/l\/|lemonsqueezy\.com\/checkout/i.test(l.href)) {
        const v = vendorForUrl(l.href);
        if (v) add(v.id, l.href.slice(0, 120));
      }
    }
    for (const v of VENDORS) if (v.inline && !out.has(v.id) && (v.category === "ecommerce" || v.category === "consent") && v.inline.some((re) => re.test(p.html))) add(v.id, p.finalUrl);
  }
  if (browser) {
    for (const r of browser.requests) {
      if (sameSite(r.url, origin)) continue;
      const v = vendorForUrl(r.url);
      if (v) add(v.id, r.url.slice(0, 160), true);
    }
  }
  return [...out.values()];
}

/** Checks that only mean something when a real browser ran the page's scripts. */
export const BROWSER_ONLY = new Set([
  "cookies.trackers_before_consent",
  "cookies.no_banner",
  "cookies.ad_pixels",
  "ai.chatbot_no_disclosure",
  "ai.no_crisis_signposting",
]);
/** "We couldn't find X" checks, unreliable when the page's links are built by JavaScript. */
export const ABSENCE_CHECKS = new Set([
  "privacy.policy_missing",
  "privacy.policy_not_on_home",
  "privacy.no_deletion_route",
  "privacy.no_ico_reference",
  "cookies.policy_missing",
  "consumer.identity_missing",
  "consumer.uk_company_details",
  "consumer.vat_number",
  "consumer.terms_missing",
  "consumer.refund_missing",
  "accessibility.statement_missing",
]);

const TECH_ALIASES: Record<string, string> = { next: "Next.js", nextjs: "Next.js", "next.js": "Next.js", react: "React", "react-dom": "React", vue: "Vue", nuxt: "Nuxt", jquery: "jQuery", wordpress: "WordPress" };

/** One entry per technology: "next 16.4.6" from a library check folds into "Next.js". */
export function mergeTechnologies(list: { name: string; version?: string }[]): { name: string; version?: string }[] {
  const out: { name: string; version?: string }[] = [];
  for (const t of list) {
    const name = TECH_ALIASES[t.name.toLowerCase()] ?? t.name;
    const existing = out.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (existing) existing.version ??= t.version;
    else out.push({ name, ...(t.version ? { version: t.version } : {}) });
  }
  return out;
}

const SUBDOMAIN_KINDS = new Set<PageKind>(["privacy", "cookies", "terms", "refund", "shipping", "legal", "dmca", "community", "deletion", "accessibility", "contact", "modern_slavery", "security"]);

function hostKey(u: string): string {
  try {
    return new URL(u).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function metaRefreshTarget(html: string, base: string): string | null {
  const tag = html.match(/<meta[^>]+http-equiv=["']?refresh["']?[^>]*>/i)?.[0];
  const content = tag?.match(/content=["']([^"']+)["']/i)?.[1];
  const url = content?.match(/^\s*\d+\s*;\s*url\s*=\s*['"]?([^'"]+)/i)?.[1];
  if (!url) return null;
  try {
    return new URL(url.replace(/&amp;/g, "&").trim(), base).toString().split("#")[0];
  } catch {
    return null;
  }
}

/** A large page with almost no links in its HTML is rendered in the browser. */
/** A consent wall, maintenance page or near-empty bot response served instead of the real home page. */
export function interstitialKind(page: Pick<PageSnapshot, "finalUrl" | "status" | "html" | "text" | "links">): "consent" | "maintenance" | "empty" | null {
  let host = "";
  try {
    host = new URL(page.finalUrl).hostname;
  } catch {}
  const title = page.html.match(/<title[^>]*>([^<]*)/i)?.[1] ?? "";
  const lead = page.text.slice(0, 2_000);
  if (/^consent\./.test(host) || /before you continue to/i.test(`${title} ${lead}`) || (/cookie consent|privacy choices/i.test(title) && page.links.length < 20)) return "consent";
  const desc = page.html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)/i)?.[1] ?? "";
  if (page.links.length < 10 && /(system |scheduled |site )?maintenance|we(?:'|’|&#39;)re working on it|temporarily unavailable|be right back|down for maintenance/i.test(`${title} ${desc} ${lead.slice(0, 400)}`)) return "maintenance";
  if (page.links.length < 3 && (page.status === 202 || page.text.length < 150)) return "empty";
  return null;
}

export const INTERSTITIAL_NOTE: Record<"consent" | "maintenance" | "empty", string> = {
  consent: "The site showed a cookie-consent page instead of its home page, so the findings below may describe that page rather than the site. Check them by hand.",
  maintenance: "The site showed a maintenance or holding page when we scanned it, so the findings below may not reflect the real site. Check them by hand or scan again later.",
  empty: "The home page came back almost empty (usually a bot check, or a page that only loads in a full browser), so the findings below need checking by hand.",
};

/** Markup checks that page scripts often fix after load (aria-labels set by JavaScript). */
/** Comment-system embeds (script or iframe hosts), not the bare words, which turn up in unrelated code. */
const COMMENT_EMBED = /\b(disqus\.com\/embed|[a-z0-9-]+\.disqus\.com|cdn\.commento\.io|commento\.io\/js|giscus\.app|utteranc\.es)/;
const SCRIPT_FIXABLE = new Set(["accessibility.form_labels", "accessibility.empty_controls"]);
/** Tools we can see in the HTML, but whether they wait for consent only shows in a browser. */
const CONSENT_GATED = new Set(["cookies.session_replay"]);

export function isScriptBuilt(home: Pick<PageSnapshot, "html" | "links">): boolean {
  return home.links.length < 8 && home.html.length > 15_000 && (home.html.match(/<script\b/gi)?.length ?? 0) >= 3;
}

export function detectTechnologies(pages: PageSnapshot[], vendors: DetectedVendor[]): { name: string; version?: string }[] {
  // Fingerprint the home page only: a big site can run one section on another stack (apple.com/today is Next.js).
  const html = ((pages.find((p) => p.kinds?.includes("home")) ?? pages[0])?.html ?? "").slice(0, 2_000_000);
  const techs: { name: string; version?: string }[] = [];
  const add = (name: string, cond: boolean) => cond && techs.push({ name });
  add("Next.js", /\/_next\/static\//.test(html));
  add("Nuxt", /\/_nuxt\//.test(html));
  add("Vite", /type="module"[^>]+src="\/assets\/index-[\w-]+\.js"/.test(html));
  add("WordPress", /wp-content\/|wp-includes\//.test(html));
  add("Webflow", /data-wf-site|webflow\.js|website-files\.com/.test(html));
  add("Wix", /static\.wixstatic\.com|wix\.com/.test(html));
  add("Squarespace", /squarespace\.com|static1\.squarespace/.test(html));
  add("Framer", /framerusercontent\.com|framer\.com\/m\//.test(html));
  // Builder fingerprints, not the word itself: a page that merely mentions Lovable or Bolt isn't built with it.
  add("Lovable", /cdn\.gpteng\.co|lovable-tagger|data-lov-id=|\/lovable-uploads\/|<meta[^>]+content=["']Lovable(?: Generated Project)?["']/i.test(html));
  add("Bolt", /<meta[^>]+content=["'][^"']*bolt\.new|bolt-badge|\.bolt\.host\//i.test(html));
  add("Replit", /<script[^>]+src=["'][^"']*replit\.(?:com|dev)\/|replit-badge|<meta[^>]+content=["'][^"']*replit\.app/i.test(html));
  add("React", /data-reactroot|__NEXT_DATA__|react-dom/.test(html));
  for (const v of vendors) if (["shopify", "woocommerce", "bigcommerce", "supabase", "firebase", "stripe"].includes(v.id)) techs.push({ name: v.name });
  return techs.filter((t, i) => techs.findIndex((x) => x.name === t.name) === i);
}

function detectSignals(ctx: Omit<ScanContext, "signals">): Signals {
  const q = ctx.q;
  const t = ctx.marketingText;
  const vendorCats = new Set(ctx.vendors.map((v) => v.category));
  // Link aggregators and forums ("42 comments" under each post): prices, "subscription" or
  // "therapy" in user posts say nothing about what the site itself sells or offers.
  const discussionLinks = ctx.home.links.filter((l) => /^\d[\d,]*\s+(comments?|replies)$/i.test(l.text.replace(/\s+/g, " ").trim())).length;
  // News and magazine sites: health, shopping or "subscription" words in articles describe the news, not the site's own offer.
  const articleLinks = ctx.home.links.filter((l) => /\/(19|20)\d{2}\/(\d{2}|[a-z]{3})\/\d{1,2}\/|\/(news|articles?)\/[a-z0-9-]{12,}/i.test(l.href)).length;
  // A shop or SaaS with a blog ("/articles/…") still sells things, so article links alone only make a publisher when nothing is for sale.
  const sells = vendorCats.has("payments") || vendorCats.has("ecommerce") || vendorCats.has("bnpl") || ctx.linkedKinds.has("pricing") || ctx.linkedKinds.has("checkout");
  const publisher = (articleLinks >= 8 && !sells) || /"@type"\s*:\s*"(NewsMediaOrganization|NewsArticle)"/.test(ctx.home.html);
  const discussion = discussionLinks >= 5;
  const forumListing = discussion || publisher;
  const priced = !forumListing && /(£|\$|€)\s?\d/.test(t);
  const buyWords = /(add to (cart|basket|bag)|buy now|checkout|shop now|order now|purchase|subscribe|get started for|start your (free )?trial|upgrade|book now)/i.test(t);
  const commerce =
    !!q.takesPayments ||
    !!q.physicalGoods ||
    vendorCats.has("payments") ||
    vendorCats.has("ecommerce") ||
    vendorCats.has("bnpl") ||
    ctx.linkedKinds.has("checkout") ||
    (priced && buyWords);
  const subscriptions = !!q.subscriptions || (priced && /(\/\s?mo(nth)?\b|per month|a month|monthly|billed (annually|yearly|monthly)|\/\s?yr|per year|subscription)/i.test(t));
  const accounts = !!q.hasAccounts || ctx.linkedKinds.has("login") || ctx.linkedKinds.has("signup") || ctx.pages.some((p) => p.forms.some((f) => f.fields.some((fl) => fl.type === "password")));
  const ai = !!q.usesAI || vendorCats.has("ai") || /(ai[- ]powered|powered by (ai|gpt|openai|claude|gemini)|ai assistant|ai chatbot|generative ai|our ai\b|llm\b|gpt-\d)/i.test(t);
  // "Join the community" / "community forum" only counts when the forum is on this site:
  // a link out to GitHub Discussions or Discord is someone else's user-to-user service.
  const onSiteCommunity = ctx.pages.some((p) =>
    p.links.some((l) => {
      if (!/join the (community|forum|discussion)|community forum|^forums?$|^community$/i.test(l.text.trim())) return false;
      try {
        const u = new URL(l.href);
        const h = u.hostname.replace(/^www\./, "");
        const site = ctx.hostname.replace(/^www\./, "");
        if (h !== site && !h.endsWith(`.${site}`)) return false;
        // "Community" is often a marketing page (ambassadors, events); a forum looks like one.
        return /^(community|forums?|discuss|discourse)\./.test(h) || /\/(forums?|discussions?|discuss|community\/(t|c|topics?|threads?))(\/|$)/i.test(u.pathname);
      } catch {
        return false;
      }
    }),
  );
  const communityOnly =
    onSiteCommunity &&
    !q.userContent &&
    !discussion &&
    !/(post a comment|leave a (comment|reply)|upload your|share your (work|photos|videos)|create a post)/i.test(t) &&
    !ctx.pages.some((p) => COMMENT_EMBED.test(p.html));
  const ugc =
    !!q.userContent ||
    /(post a comment|leave a (comment|reply)|upload your(?! (own )?(designs?|photos?|images?|logos?|artwork|pictures?|cv|résumé|resume|files?|documents?))|share your (work|photos|videos)|create a post)/i.test(t) ||
    onSiteCommunity ||
    discussion ||
    ctx.pages.some((p) => (!p.kinds.includes("careers") && p.forms.some((f) => f.fields.some((fl) => fl.type === "file" && !/(cv|resume|résumé|cover.?letter|application|attachment)/i.test(`${fl.name} ${fl.id} ${fl.label}`)) && !/(apply|application|cv|resume|vacanc|position)/i.test(f.text))) || COMMENT_EMBED.test(p.html));
  const kids = !!q.servesUnder18 || (!forumListing && (t.match(/(for kids|for children|year[- ]olds?|primary school|homework help|key stage [12]|children'?s (games|stories|learning))/gi)?.length ?? 0) >= 2);
  const health = !!q.healthData || (!forumListing && /(symptom|telehealth|telemedicine|therapy|therapist|mental health|patients?|clinic\b|medical records|health data|wellness app)/i.test(t));
  const finance = !!q.financialData || (!forumListing && /(crypto(currency)?|trading|invest(ing|ment)|forex|loans?|credit score|mortgage|wealth management)/i.test(t));
  const careers = ctx.linkedKinds.has("careers");
  // "In stock" alone is too weak: inventory and stock-trading copy uses it too.
  const physicalGoods = !!q.physicalGoods || vendorCats.has("ecommerce") || /(free (uk )?(delivery|shipping)|ships (to|within|worldwide)|add to (cart|basket|bag)|dispatch(ed)? (within|in))/i.test(t);
  const host = ctx.hostname;
  const ukBusiness = q.basedIn === "UK" || /\.uk$/.test(host) || /£\s?\d/.test(t) || /registered in (england|scotland|wales|northern ireland)|companies house/i.test(ctx.allText);
  const appLinks = [...new Set(ctx.pages.flatMap((p) => p.links.filter((l) => /apps\.apple\.com|itunes\.apple\.com|play\.google\.com\/store\/apps/.test(l.href)).map((l) => l.href)))];
  // Business-to-business products: consumer-only rules (14-day cancellation, VAT-inclusive prices…) don't apply.
  const b2bHits = new Set((t.match(/(book a demo|request a demo|schedule a demo|get a demo|contact sales|talk to (our )?sales|per (seat|user|member)\b|for teams\b|enterprise plan|for enterprises?|api (docs|reference)|developer docs|sso\b|saml|soc 2)/gi) ?? []).map((m) => m.toLowerCase()));
  const b2b = q.audience ? q.audience === "businesses" : b2bHits.size >= 3 && !physicalGoods;
  const publicSector = /(^|\.)(gov|nhs|police|mod|parliament|ac|sch)\.uk$|(^|\.)gov(\.[a-z]{2})?$|(^|\.)europa\.eu$/.test(host);
  return { commerce, subscriptions, accounts, ai, ugc, kids, health, finance, careers, physicalGoods, ugcElsewhere: communityOnly, ukBusiness: ukBusiness && !publicSector, b2b, appLinks, publisher, publicSector };
}

function packsFor(signals: Signals, allowed: RulePack[]): { run: RulePack[]; available: RulePack[] } {
  const want = new Set<RulePack>(["core"]);
  if (signals.commerce) want.add("ecommerce");
  if (signals.subscriptions) want.add("subscriptions");
  if (signals.ai) want.add("ai");
  if (signals.ugc) want.add("ugc");
  if (signals.careers) want.add("employment");
  if (signals.kids) want.add("kids");
  if (signals.health) want.add("health");
  if (signals.finance) want.add("finance");
  const allowedSet = new Set<RulePack>(["core", ...allowed]);
  const run: RulePack[] = [];
  const available: RulePack[] = [];
  for (const p of want) {
    if (!PREMIUM_PACKS.includes(p) || allowedSet.has(p)) run.push(p);
    else available.push(p);
  }
  return { run, available };
}

export async function runScan(opts: ScanOptions): Promise<ScanResult> {
  if (opts.mode !== "passive" && opts.mode !== "verified") {
    throw new TypeError(`Unknown scan mode ${JSON.stringify(opts.mode)}; use "passive" or "verified".`);
  }
  if (opts.mode === "verified" && opts.ownershipVerified !== true) {
    throw new TypeError('Verified mode sends active probes to the target and its backends. Pass ownershipVerified: true only after you have proved the requester controls the target.');
  }
  const { rules, detectors } = pluginRegistries(opts);
  const extraRuleIds = new Set((opts.extraRules ?? []).map((rule) => rule.id));
  const ruleTimeoutMs = opts.ruleTimeoutMs ?? 10_000;
  const started = Date.now();
  const throwIfAborted = () => {
    if (opts.signal?.aborted) throw new ScanTimeoutError();
  };
  const progress = async (p: number, stage: string) => {
    throwIfAborted();
    await opts.onProgress?.({ progress: p, stage });
    throwIfAborted();
  };
  const target = normaliseTarget(opts.url);
  const isLocal = isLocalHostname(target.hostname);
  if (isLocal && !opts.allowPrivateTargets) throw new ScanBlockedError("Local and private addresses can't be scanned.", "private");
  const http = new HttpClient({ allowPrivate: !!opts.allowPrivateTargets, maxRequests: opts.mode === "verified" ? 120 : 70, signal: opts.signal, onRequest: opts.onRequest });
  const notes: string[] = [];
  const optionalFetch = async <T>(request: Promise<T>): Promise<T | null> => {
    try {
      return await request;
    } catch (error) {
      if (error instanceof ScanTimeoutError || opts.signal?.aborted) throw new ScanTimeoutError();
      return null;
    }
  };

  // 1. robots.txt
  await progress(5, "Reading robots.txt");
  let robotsRes;
  try {
    robotsRes = await http.get(`${target.origin}/robots.txt`, { maxBytes: 500_000, accept: "text/plain,*/*" });
  } catch (e) {
    if (e instanceof BlockedTargetError) throw new ScanBlockedError("This address resolves to a private network and can't be scanned.", "private");
    throw e;
  }
  const robots = parseRobots(robotsRes && robotsRes.status === 200 && !/text\/html/i.test(robotsRes.contentType) ? robotsRes.body : null);
  if (robots.blocked) throw new ScanBlockedError("This site's robots.txt asks crawlers like LooksClearBot not to visit, so we didn't scan it.", "robots");
  if (robots.crawlDelay) http.setCrawlDelay(robots.crawlDelay);
  throwIfAborted();
  const allowed = (u: string) => {
    try {
      const x = new URL(u);
      return isAllowed(robots, x.pathname + x.search);
    } catch {
      return false;
    }
  };

  // 2. Homepage
  await progress(10, "Loading the homepage");
  let homeRes;
  try {
    homeRes = await http.get(target.toString());
  } catch (e) {
    if (e instanceof BlockedTargetError) throw new ScanBlockedError("This address resolves to a private network and can't be scanned.", "private");
    throw e;
  }
  if (!homeRes) throw new ScanBlockedError("We couldn't reach this site. Check the URL and that it's publicly available.", "unreachable");
  throwIfAborted();
  // A bot-protection challenge (Cloudflare "Just a moment…", Akamai, DataDome…) is not the
  // site itself: scanning it would report the challenge page's gaps as the site's.
  if (isBotChallenge(homeRes.status, homeRes.headers, homeRes.body)) {
    throw new ScanBlockedError("This site's bot protection blocked LooksClearBot, so we couldn't see the real pages and didn't score it.", "bot_protection");
  }
  // One slow response is often network noise; take the better of two before calling the site slow (OPS-003).
  if (homeRes.ttfbMs > 1_800) {
    const again = await http.timeToFirstByte(homeRes.finalUrl);
    if (again !== null && again < homeRes.ttfbMs) homeRes = { ...homeRes, ttfbMs: again };
  }
  let home = parsePage(homeRes, ["home"]);
  const origin = new URL(home.finalUrl).origin;
  const finalHost = new URL(home.finalUrl).hostname;

  // 3. Browser (passive load, no interaction)
  let browser: BrowserHomeResult | null = null;
  let session: BrowserSession | null = null;
  let rawConsent: RawConsentState[] = [];
  if (opts.useBrowser) {
    await progress(18, "Loading the page in a browser without clicking anything");
    session = await BrowserSession.open(!!opts.allowPrivateTargets, { signal: opts.signal });
    if (session) {
      browser = await bounded(session.inspectHome(home.finalUrl, finalHost, axeSource()), 90_000, null);
      if (!browser) notes.push("The browser check couldn't complete; cookie timing was inferred from the page source.");
      else if (browser.consent.found) {
        await progress(24, "Testing cookie choices: accept, reject and customise");
        rawConsent = await bounded(session.consentJourney(browser.finalUrl, finalHost), 120_000, []);
      }
    } else {
      notes.push("No headless browser was available, so cookie timing and colour contrast were inferred from the page source.");
    }
    const blockedBrowserHosts = new Set(session?.blockedHosts ?? []);
    if (blockedBrowserHosts.size) notes.push(`Browser requests to ${blockedBrowserHosts.size} private or blocked hosts were refused.`);
  } else {
    notes.push("Browser checks were skipped for this scan; cookie timing was inferred from the page source.");
  }
  throwIfAborted();

  // Client-rendered apps (Lovable, Bolt, v0 …) ship an empty HTML shell, and many sites
  // render footers with JS. When a browser load succeeded, read the rendered DOM: it's
  // exactly what a visitor sees. Response headers still come from the plain request.
  const staticTextLength = home.text.length;
  const spa = staticTextLength < 200 && home.scripts.some((s) => s.src) && /<div[^>]+id=["'](root|app|__next|__nuxt|svelte)["'][^>]*>\s*<\/div>/i.test(home.html);
  if (browser?.html && browser.ok) {
    const rendered = parsePage({ ...homeRes, body: browser.html }, ["home"]);
    if (rendered.text.length >= staticTextLength * 0.5) home = rendered;
    if (spa) notes.push("This site renders in the browser, so we read the rendered page.");
  }

  try {
    // 4. Crawl linked pages
    await progress(30, "Finding policy and key pages");
    const pages: PageSnapshot[] = [home];
    const linkedKinds: ScanContext["linkedKinds"] = new Map();
    const brokenLinks: ScanContext["brokenLinks"] = [];
    // Pages on this site that bot protection refused: anything we "didn't find" may be on them.
    const refusedPages: string[] = [];
    const maxPages = opts.mode === "verified" ? 30 : 14;
    const fetched = new Set<string>([home.finalUrl.split("#")[0], target.toString().split("#")[0]]);

    const discover = (page: PageSnapshot, fromHome: boolean) => {
      for (const l of page.links) {
        if (!/^https?:/.test(l.href) || !sameSite(l.href, origin)) continue;
        const kinds = classifyLink(l.href, l.text);
        for (const k of kinds) if (!linkedKinds.has(k)) linkedKinds.set(k, { url: l.href.split("#")[0], fromHome });
      }
    };
    discover(home, true);

    const fetchKind = async (kind: PageKind) => {
      const entry = linkedKinds.get(kind);
      if (!entry || pages.length >= maxPages) return;
      if (fetched.has(entry.url)) {
        const existing = pages.find((p) => p.finalUrl === entry.url || p.url === entry.url);
        if (existing && !existing.kinds.includes(kind)) existing.kinds.push(kind);
        return;
      }
      // Help centres and product pages on other subdomains aren't this site; its legal pages often are.
      if (!SUBDOMAIN_KINDS.has(kind) && hostKey(entry.url) !== hostKey(home.finalUrl)) return;
      if (!allowed(entry.url)) {
        const u = new URL(entry.url);
        const note = `Skipped ${u.host}${u.pathname}${u.search ? u.search.slice(0, 40) : ""} because robots.txt disallows it.`;
        if (!notes.includes(note)) notes.push(note);
        return;
      }
      fetched.add(entry.url);
      let res = await optionalFetch(http.get(entry.url));
      // Stub pages that only bounce on via <meta refresh> (Google's /intl/en/policies/privacy/).
      const refresh = res && res.status === 200 && res.body.length < 8_000 ? metaRefreshTarget(res.body, res.finalUrl) : null;
      if (refresh && sameSite(refresh, origin) && allowed(refresh) && !fetched.has(refresh)) {
        fetched.add(refresh);
        res = (await optionalFetch(http.get(refresh))) ?? res;
      }
      // A policy link that redirects to the parent company's policy (YouTube -> policies.google.com)
      // is still a working policy link. Anything else that leaves the site isn't this site's page.
      const offsite = !!res && !sameSite(res.finalUrl, origin);
      entry.status = res?.status ?? 0;
      if (offsite && !(res!.status < 400 && ["privacy", "terms", "cookies"].includes(kind))) return;
      const refused = !!res && !offsite && ([401, 403, 429].includes(res.status) || isBotChallenge(res.status, res.headers, res.body));
      if (refused && hostKey(res!.finalUrl) === hostKey(home.finalUrl)) refusedPages.push(entry.url);
      if (refused && res!.status < 400) return;
      if (!res || res.status >= 400) {
        // 401/403/429 usually mean a help centre's bot protection turned us away, not a broken link.
        if (res && ![401, 403, 429].includes(res.status) && ["privacy", "cookies", "terms", "refund", "contact", "accessibility", "shipping"].includes(kind)) brokenLinks.push({ url: entry.url, status: res.status, kind });
        return;
      }
      if (!/html|xml|text\/plain/i.test(res.contentType)) return;
      let html = res.body;
      const thin = parsePage(res, []).text.length < 400;
      if ((spa || thin) && session) {
        const rendered = await bounded(session.render(res.finalUrl), 40_000, null);
        if (rendered?.html) html = rendered.html;
      }
      const kinds = classifyLink(entry.url, "").concat(kind).filter((k, i, a) => a.indexOf(k) === i);
      const page = parsePage({ ...res, body: html }, kinds);
      pages.push(page);
      discover(page, false);
    };

    for (const k of KIND_PRIORITY) await fetchKind(k);
    // Second pass for kinds discovered on fetched pages (e.g. a /legal hub).
    for (const k of KIND_PRIORITY) if (!pages.some((p) => p.kinds.includes(k))) await fetchKind(k);
    throwIfAborted();

    // 5. Public assets referenced by the pages
    await progress(50, "Reading scripts and stylesheets");
    const assets: Asset[] = [];
    const scriptUrls = [...new Set(pages.flatMap((p) => p.scripts.map((s) => s.src).filter((s): s is string => !!s && sameSite(s, origin))))].slice(0, opts.mode === "verified" ? 30 : 15);
    const cssUrls = [...new Set(pages.flatMap((p) => p.stylesheets.filter((s) => sameSite(s, origin))))].slice(0, 6);
    for (const u of scriptUrls) {
      if (!allowed(u)) continue;
      const r = await optionalFetch(http.get(u, { maxBytes: 4_000_000, accept: "*/*" }));
      if (r && r.status === 200) assets.push({ url: u, kind: "js", status: r.status, content: r.body });
    }
    for (const u of cssUrls) {
      if (!allowed(u)) continue;
      const r = await optionalFetch(http.get(u, { maxBytes: 1_500_000, accept: "text/css,*/*" }));
      if (r && r.status === 200) assets.push({ url: u, kind: "css", status: r.status, content: r.body });
    }
    // Source maps the scripts themselves point to.
    for (const a of assets.filter((x) => x.kind === "js").slice(0, 6)) {
      const m = a.content.slice(-600).match(/\/\/[#@]\s*sourceMappingURL=([^\s'"]+)/);
      if (!m || m[1].startsWith("data:")) continue;
      const mapUrl = new URL(m[1], a.url).toString();
      if (!sameSite(mapUrl, origin) || !allowed(mapUrl)) continue;
      const r = await optionalFetch(http.get(mapUrl, { maxBytes: 8_000_000, accept: "application/json,*/*" }));
      if (r && r.status === 200 && /"sources"\s*:/.test(r.body.slice(0, 5000))) assets.push({ url: mapUrl, kind: "map", status: 200, content: r.body });
    }
    throwIfAborted();

    // 6. Transport, DNS and well-known files
    await progress(60, "Checking SSL, security headers and email DNS");
    const domain = registrableDomain(finalHost);
    const [tls, emailDns, httpProbe, secTxt, preloaded, mobileHome] = await Promise.all([
      isLocal ? Promise.resolve(null) : inspectTls(finalHost, !!opts.allowPrivateTargets),
      isLocal ? Promise.resolve(null) : inspectEmailDns(domain).catch((error) => {
        if (error instanceof ScanTimeoutError || opts.signal?.aborted) throw new ScanTimeoutError();
        return null;
      }),
      isLocal || !allowed("/") ? Promise.resolve(null) : optionalFetch(http.get(`http://${finalHost}/`, { followRedirects: false, maxBytes: 50_000 })),
      allowed("/.well-known/security.txt") ? optionalFetch(http.get(`${origin}/.well-known/security.txt`, { maxBytes: 50_000, accept: "text/plain" })) : Promise.resolve(null),
      isLocal || home.headers["strict-transport-security"] ? Promise.resolve(undefined) : hstsPreloaded(finalHost, domain),
      // Some sites (Google among them) only send a viewport tag to phones.
      home.meta["viewport"] ? Promise.resolve(null) : optionalFetch(http.get(home.finalUrl, { userAgent: MOBILE_USER_AGENT })),
    ]);
    throwIfAborted();
    const mobileViewport = mobileHome && mobileHome.status === 200 ? parsePage(mobileHome, ["home"]).meta["viewport"] : undefined;
    if (isLocal) notes.push("SSL, HTTP redirect and email DNS checks were skipped because the target is a local address.");
    const httpRedirect = httpProbe
      ? {
          checked: true,
          status: httpProbe.status,
          redirectsToHttps: httpProbe.status >= 300 && httpProbe.status < 400 && /^https:/i.test(httpProbe.headers["location"] ?? ""),
          servesHttp: httpProbe.status === 200,
        }
      : { checked: false, redirectsToHttps: false, servesHttp: false };
    const secFound = !!secTxt && secTxt.status === 200 && /^\s*contact:/im.test(secTxt.body) && !/text\/html/i.test(secTxt.contentType);
    const securityTxt = {
      // Blocked (401/403/429), robots-disallowed or failed fetches tell us nothing either way.
      checked: !!secTxt && (secTxt.status === 200 || secTxt.status === 404 || secTxt.status === 410),
      found: secFound,
      url: secFound ? secTxt!.finalUrl : undefined,
      contact: secFound ? secTxt!.body.match(/^\s*contact:\s*(.+)$/im)?.[1]?.trim() : undefined,
      expires: secFound ? secTxt!.body.match(/^\s*expires:\s*(.+)$/im)?.[1]?.trim() : undefined,
    };

    // 7. Policies
    await progress(68, "Reading your policies");
    const policies: ScanContext["policies"] = {};
    for (const kind of POLICY_KINDS) {
      const page = pages.find((p) => p.kinds.includes(kind) && p.status < 400 && p !== home);
      if (page && page.text.length > 200) {
        policies[kind] = { url: page.finalUrl, text: page.text, textLower: page.textLower, lastUpdated: findPolicyDate(page.text) } satisfies PolicyDoc;
      }
    }

    const vendors = detectVendors(pages, browser, origin);
    const allText = pages.map((p) => p.textLower).join(" \n ");
    const marketingText = pages
      .filter((p) => !p.kinds.some((k) => ["privacy", "cookies", "terms", "refund", "accessibility", "legal", "dmca", "community", "security", "ai"].includes(k)))
      .map((p) => p.textLower)
      .join(" \n ");

    const base: Omit<ScanContext, "signals"> = {
      options: opts,
      q: opts.questionnaire,
      target,
      origin,
      hostname: finalHost,
      domain,
      isLocal,
      http,
      robots,
      home,
      pages,
      linkedKinds,
      brokenLinks,
      tls,
      httpRedirect,
      emailDns,
      assets,
      vendors,
      browser,
      consentStates: browser ? analyseConsentJourney(browser, rawConsent) : [],
      securityTxt,
      policies,
      policyAnalysis: null,
      allText,
      marketingText,
      technologies: detectTechnologies(pages, vendors),
      priorFindings: [],
      notes,
      mobileViewport,
      hstsPreloaded: preloaded,
    };
    const ctx: ScanContext = { ...base, signals: detectSignals(base) };

    if (policies.privacy) {
      const useAi = opts.useAI && aiAvailable();
      if (useAi) await progress(74, "Reading your privacy policy with AI");
      ctx.policyAnalysis = (useAi ? await analysePolicyWithAI(policies.privacy, opts.aiModel) : null) ?? analysePolicyHeuristic(policies.privacy);
    }
    throwIfAborted();

    // 8. Rules
    await progress(82, "Checking against the rule library");
    const { run: packsRun, available: packsAvailable } = packsFor(ctx.signals, opts.allowedPacks);
    const packSet = new Set(packsRun);
    const applicable = rules.filter((r) => ruleApplies(r, packSet, opts, ctx.q, detectors));
    const findings: Finding[] = [];
    const runRule = async (rule: Rule) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const evaluation = detectors[rule.detection.detector](ctx, rule);
        const out = extraRuleIds.has(rule.id)
          ? await Promise.race([
              evaluation,
              new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new PluginRuleTimeoutError(rule.id, rule.detection.detector, ruleTimeoutMs)), ruleTimeoutMs);
              }),
            ])
          : await evaluation;
        findings.push(...out);
      } catch (err) {
        if (err instanceof PluginRuleTimeoutError) {
          notes.push(err.message);
          return;
        }
        if (err instanceof ScanTimeoutError || opts.signal?.aborted) throw new ScanTimeoutError();
        if (extraRuleIds.has(rule.id)) {
          notes.push(`Custom rule "${rule.id}" failed: ${err instanceof Error ? err.message : String(err)}`);
          return;
        }
        if (process.env.NODE_ENV !== "production") console.warn(`[looksclear] detector ${rule.detection.detector} failed`, err);
      } finally {
        if (timer) clearTimeout(timer);
      }
    };
    for (const rule of applicable.filter((r) => !SECOND_PASS.has(r.detection.detector))) await runRule(rule);
    ctx.priorFindings = [...findings];
    for (const rule of applicable.filter((r) => SECOND_PASS.has(r.detection.detector))) await runRule(rule);
    throwIfAborted();

    // 9. Issues + scores
    await progress(94, "Scoring");
    throwIfAborted();
    const byId = Object.fromEntries(rules.map((r) => [r.id, r]));
    const juris = new Set(opts.jurisdictions);
    const showJ = (j: string) => juris.has(j === "US-STATE" ? "US" : (j as "UK" | "EU" | "US"));
    const observedAt = new Date().toISOString();
    const answered = Object.values(opts.questionnaire ?? {}).some((v) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length));
    const issues: Issue[] = rankIssues(
      findings.map((f) => {
        const r = byId[f.ruleId];
        const confidence = f.confidence ?? 0.8;
        return {
          ruleId: r.id,
          category: r.category,
          severity: f.severity ?? r.severity,
          title: r.title,
          description: r.description,
          jurisdictions: r.jurisdictions.filter(showJ),
          laws: r.laws.filter((l) => showJ(l.jurisdiction) || !["UK", "EU", "US", "US-STATE"].includes(l.jurisdiction) || r.laws.every((x) => !showJ(x.jurisdiction))),
          consequence: r.consequence,
          fix: r.fix,
          evidence: f.evidence,
          note: f.note,
          confidence,
          method: r.detection.method,
          rank: 0,
          confidenceLabel: confidenceLabel({ method: r.detection.method, confidence, category: r.category, detector: r.detection.detector }),
          appliesBecause: appliesBecause(r, packSet, opts.jurisdictions, answered),
          observedAt,
        };
      }),
    );
    // Without a browser some checks can't be judged: consent and tracking happen in JavaScript,
    // and on script-built pages the footer links (privacy, terms, refunds) may never appear in
    // the HTML. Those matches become "not confirmed" notes instead of scored issues.
    const unconfirmed: UnconfirmedCheck[] = [];
    let reported = issues;
    const interstitial = interstitialKind(home);
    if (interstitial) notes.unshift(INTERSTITIAL_NOTE[interstitial]);
    const review = (i: Issue, note: string): Issue => {
      const confidence = Math.min(i.confidence, 0.55);
      return { ...i, confidence, confidenceLabel: "needs_review", note: i.note ? `${i.note} ${note}` : note };
    };
    const partlyRefused = refusedPages.length > 0;
    if (!browser || interstitial || partlyRefused) {
      const scriptBuilt = !browser && isScriptBuilt(home);
      // A big page with no privacy, terms or legal link at all usually has a footer drawn by JavaScript.
      const fromHome = (k: PageKind) => linkedKinds.get(k)?.fromHome;
      const footerMissing = !browser && home.links.length >= 40 && !(["privacy", "terms", "cookies", "legal"] as PageKind[]).some(fromHome);
      reported = rankIssues(
        issues
          .filter((i) => {
            const d = byId[i.ruleId].detection.detector;
            const reason =
              !browser && BROWSER_ONLY.has(d)
                ? "This depends on what scripts do in a real browser, and no browser was available for this scan."
                : interstitial && ABSENCE_CHECKS.has(d)
                  ? "We were shown a holding or consent page rather than the site, so we couldn't look for this."
                  : partlyRefused && ABSENCE_CHECKS.has(d)
                    ? `The site's bot protection refused ${refusedPages.length} of its pages, so this may be on a page we couldn't read.`
                  : (scriptBuilt || footerMissing) && ABSENCE_CHECKS.has(d)
                    ? scriptBuilt
                      ? "The home page is built by JavaScript, so links we look for may only appear in a real browser."
                      : "The home page has no privacy, terms or legal links in its HTML, so its footer is probably added by JavaScript."
                    : null;
            if (!reason) return true;
            unconfirmed.push({ ruleId: i.ruleId, category: i.category, title: i.title, detail: i.evidence[0]?.detail ?? i.evidence[0]?.snippet ?? "", reason });
            return false;
          })
          .map((i) => {
            const d = byId[i.ruleId].detection.detector;
            if (interstitial) return review(i, "Found on a holding or consent page, not necessarily the real site.");
            if (!browser && SCRIPT_FIXABLE.has(d)) return review(i, "Page scripts can add labels after loading, and no browser ran on this scan.");
            if (!browser && CONSENT_GATED.has(d)) return review({ ...i, severity: i.severity === "high" ? "medium" : i.severity }, "The script is in the page, but without a browser we can't tell whether it waits for cookie consent before recording.");
            return i;
          }),
      );
      if (scriptBuilt) notes.push("The home page is built mostly by JavaScript, so checks for missing pages or links weren't scored on this fetch-only scan.");
      else if (footerMissing) notes.push("The home page HTML has no privacy, terms or legal links, so checks for missing pages weren't scored on this fetch-only scan.");
    }
    const checkedByCategory: Record<string, number> = {};
    for (const r of applicable) checkedByCategory[r.category] = (checkedByCategory[r.category] ?? 0) + 1;

    const counts = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const i of reported) counts[i.severity]++;

    await progress(100, "Done");
    throwIfAborted();
    return {
      url: target.toString(),
      finalUrl: home.finalUrl,
      domain,
      score: overallScore(reported),
      categoryScores: categoryScores(reported, checkedByCategory),
      issues: reported,
      summary: {
        pagesScanned: pages.map((p) => ({ url: p.finalUrl, kinds: p.kinds, status: p.status })),
        vendors: vendors.map((v) => ({ id: v.id, name: v.name, category: v.category, firedBeforeConsent: v.firedBeforeConsent })),
        counts,
        rulesChecked: applicable.length,
        browserUsed: !!browser,
        aiUsed: ctx.policyAnalysis?.source === "ai",
        packsRun,
        packsAvailable,
        durationMs: Date.now() - started,
        notes,
        technologies: mergeTechnologies(ctx.technologies),
        observed: observedBehaviour(pages, browser, policies, finalHost, ctx.consentStates),
        ...(unconfirmed.length ? { unconfirmed } : {}),
        ...(interstitial ? { interstitial } : {}),
        engineVersion: ENGINE_VERSION,
      },
    };
  } finally {
    await session?.close();
  }
}

export { normaliseTarget, registrableDomain } from "./net";
