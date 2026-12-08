import * as cheerio from "cheerio";
import type { CheerioAPI } from "cheerio";
import type { FetchResult } from "./net";

export type PageKind =
  | "home"
  | "privacy"
  | "cookies"
  | "terms"
  | "refund"
  | "shipping"
  | "accessibility"
  | "contact"
  | "about"
  | "pricing"
  | "signup"
  | "login"
  | "checkout"
  | "careers"
  | "legal"
  | "ai"
  | "dmca"
  | "community"
  | "deletion"
  | "modern_slavery"
  | "security"
  | "reviews"
  | "product"
  | "other";

export interface LinkInfo {
  href: string;
  text: string;
  inFooter: boolean;
}

export interface FormField {
  tag: string;
  type: string;
  name: string;
  id: string;
  autocomplete: string;
  placeholder: string;
  label: string;
  hasLabel: boolean;
  checked: boolean;
  hidden: boolean;
}

export interface FormInfo {
  action: string;
  method: string;
  fields: FormField[];
  /** Visible text inside the form plus a little after it (privacy notices often sit just below). */
  text: string;
  html: string;
}

export interface PageSnapshot {
  url: string;
  finalUrl: string;
  status: number;
  headers: Record<string, string>;
  setCookies: string[];
  html: string;
  /** Visible text, whitespace-normalised. */
  text: string;
  textLower: string;
  title: string;
  kinds: PageKind[];
  links: LinkInfo[];
  forms: FormInfo[];
  scripts: { src?: string; inline?: string; type?: string; attrs: Record<string, string> }[];
  stylesheets: string[];
  inlineStyles: string;
  images: { src: string; alt: string | undefined; role?: string; ariaHidden: boolean; width?: string; height?: string }[];
  iframes: string[];
  meta: Record<string, string>;
  htmlLang?: string;
  ttfbMs: number;
  bytes: number;
  $: CheerioAPI;
}

/**
 * Page kinds are recognised from whole URL path segments (so "biscuits-cookies" or
 * "/conditions/joint-health" don't count) or from short link labels (so a long
 * product name containing "support" doesn't count).
 */
const KIND_RULES: { kind: PageKind; seg: RegExp; text: RegExp; path?: RegExp }[] = [
  { kind: "privacy", seg: /^(privacy|privacy-?(policy|notice|statement|centre|center|and-cookies|cookie-policy)|datenschutz|data-protection|gdpr|privacidad)$|^privacy[-_](policy|policies|notice|statement)/, text: /\bprivacy\b(?![ -](shield|framework|focused|friendly|first))|^data protection$|^datenschutz/i },
  { kind: "cookies", seg: /^(cookies?|cookie-?(policy|notice|settings|preferences|statement)|cookies-policy)$|(^|-)cookie-?(policy|notice|statement)$/, text: /\bcookie (policy|notice|settings|preferences)\b|^cookies$|^cookie settings$/i },
  { kind: "terms", seg: /^(terms|tos|eula|terms-?(of-service|of-use|and-conditions|conditions|of-sale)|user-agreement|conditions-of-(use|sale)|legal-terms)$|^terms[-_]/, text: /^(terms|terms (of (service|use|sale)|and conditions|& conditions)|t&cs?|user agreement|conditions of (use|sale))$/i },
  { kind: "refund", seg: /^(refunds?|returns?|cancellations?)$|(^|-)(refunds?|returns?)(-policy|-and-refunds|-and-exchanges|-and-returns)?$|^cancellation-policy$|^money-back/, text: /^(refunds?|returns|returns? (policy|& refunds|and refunds)|refund policy|cancellation( policy)?|money-back guarantee)$/i },
  { kind: "shipping", seg: /^(shipping|delivery)(-?(info|information|policy|and-returns|times|rates))?$|(^|-)(shipping|delivery)-(info|information|policy)$/, text: /^(shipping|delivery)( (info|information|policy|& returns|and returns|times))?$/i },
  { kind: "accessibility", seg: /(^|-)(accessibility|a11y)(-statement)?$/, text: /\baccessibility\b/i },
  { kind: "contact", seg: /^(contact|contact-?us|support|help|help-?cent(re|er)|customer-?service)$/, text: /^(contact( us)?|get in touch|support|help( cent(re|er))?|customer (service|support))$/i },
  { kind: "about", seg: /^(about|about-?us|company|who-we-are|our-story)$/, text: /^(about( us)?|our story|company|who we are)$/i },
  { kind: "pricing", seg: /^(pricing|plans|prices|plans-and-pricing|membership)$/, text: /^(pricing|plans( (&|and) pricing)?|prices)$/i },
  { kind: "signup", seg: /^(sign-?up|register|join|get-started|create-account|start-free|registration)$/, text: /^(sign up|register|get started|create (an |your )?account|start (free|for free|your free trial)|try (it )?(for )?free)/i },
  { kind: "login", seg: /^(log-?in|sign-?in|account|auth)$/, text: /^(log ?in|sign ?in)$/i },
  { kind: "checkout", seg: /^(checkout|cart|basket|bag)$/, text: /^(checkout|cart|basket|bag|view (cart|basket))$/i },
  { kind: "careers", seg: /^(careers?|jobs|join-us|work-with-us|hiring|vacancies)$/, text: /^(careers|jobs|we'?re hiring|join (us|our team)|vacancies)$/i },
  { kind: "legal", seg: /^(legal|imprint|impressum|policies)$/, text: /^(legal|imprint|impressum|policies|legal (info|information|notices?))$/i },
  { kind: "ai", seg: /^(ai|ai-?(policy|disclosure|use|transparency|addendum)|responsible-ai|artificial-intelligence)$/, text: /\b(ai (policy|disclosure|use|transparency)|responsible ai|use of ai|how we use ai)\b/i },
  { kind: "dmca", seg: /^(dmca|copyright|copyright-policy)$/, text: /\b(dmca|copyright (policy|complaints|infringement))\b/i },
  { kind: "community", seg: /^(community-guidelines|(news|site|posting|forum)?guidelines|content-policy|acceptable-use(-policy)?|aup|community-standards|house-rules|code-of-conduct|forum-rules)(\.html?)?$/, text: /\b(community guidelines|content policy|acceptable use( policy)?|community (rules|standards)|code of conduct|house rules|forum rules)\b|^(site |posting |forum )?guidelines$/i },
  { kind: "deletion", seg: /^(delete-?(my-)?account|account-deletion|data-deletion|delete-data)$/, text: /\b(delete (my |your )?(account|data)|account deletion|data deletion)\b/i },
  { kind: "modern_slavery", seg: /modern-slavery/, text: /modern slavery/i },
  { kind: "security", seg: /^(security|trust|trust-cent(er|re)|vulnerability-disclosure|responsible-disclosure)$/, text: /^(security|trust( cent(er|re))?|report a vulnerability|responsible disclosure)$/i },
  { kind: "reviews", seg: /^(reviews|testimonials|customer-reviews|reviews?-policy)$/, text: /^(reviews|testimonials|customer reviews)$/i },
  { kind: "product", seg: /(?!)/, text: /(?!)/, path: /\/products?\/[^/]+|\/shop\/[^/]+\/[^/]+|\/item\/|\/p\/[^/]+/i },
];

const TOPIC_SECTIONS = /^(industries|industry|solutions|use-cases|case-studies|customers|blog|news|articles|guides|templates|integrations|glossary)$/;
const VOID_ELEMENTS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const AUTO_CLOSED_GROUPS = [["li"], ["dt", "dd"], ["p"], ["rt", "rp"], ["option"], ["optgroup"], ["tr"], ["td", "th"]];
const BLOCK_ELEMENTS = new Set(["address", "article", "aside", "blockquote", "div", "dl", "fieldset", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "main", "nav", "ol", "p", "pre", "section", "table", "ul"]);
const MARKUP_TOKENS = /<!--[\s\S]*?-->|<(script|style|textarea|title)\b[^>]*>[\s\S]*?<\/\1\s*>|<\/?[a-z][a-z\d:-]*\b[^>]*>/gi;

function exceedsMarkupDepth(html: string, limit: number): boolean {
  let depth = 0;
  for (const match of html.matchAll(MARKUP_TOKENS)) {
    const token = match[0];
    if (token.startsWith("<!--") || /^<(script|style|textarea|title)\b/i.test(token)) continue;
    if (/^<\//.test(token)) {
      depth = Math.max(0, depth - 1);
      continue;
    }
    const name = token.match(/^<([a-z][a-z\d:-]*)/i)?.[1].toLowerCase();
    if (name && !VOID_ELEMENTS.has(name) && !/\/\s*>$/.test(token) && ++depth > limit) return true;
  }
  return false;
}

/**
 * A parser depth limit, not an HTML sanitiser. Pages nested more than 1,000 levels deep would make
 * cheerio recurse too far, so tags past depth 256 are dropped before parsing. Dropping a tag can
 * join the text around it, so the result is not "safe" HTML, and nothing relies on it being so: it
 * is only parsed by cheerio for analysis, never rendered or executed. Anything taken from it, such
 * as form markup in evidence, is as untrusted as the original page, and consumers must escape it.
 */
function boundedMarkupNesting(html: string): string {
  if (!exceedsMarkupDepth(html, 1_000)) return html;
  const maxDepth = 256;
  const stack: { name: string; kept: boolean }[] = [];
  let depth = 0;
  const closeImplicit = (names: string[]) => {
    for (let i = stack.length - 1; i >= 0; i--) {
      if (!names.includes(stack[i].name)) continue;
      const removed = stack.splice(i);
      depth -= removed.filter((entry) => entry.kept).length;
      return;
    }
  };
  return html.replace(MARKUP_TOKENS, (token) => {
    if (token.startsWith("<!--") || /^<(script|style|textarea|title)\b/i.test(token)) return token;
    const closing = /^<\//.test(token);
    const name = token.match(/^<\/?([a-z][a-z\d:-]*)/i)?.[1].toLowerCase();
    if (!name) return token;
    if (closing) {
      let index = -1;
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].name === name) {
          index = i;
          break;
        }
      }
      if (index === -1) return token;
      const removed = stack.splice(index);
      depth -= removed.filter((entry) => entry.kept).length;
      return removed[0].kept ? token : "";
    }
    if (VOID_ELEMENTS.has(name) || /\/\s*>$/.test(token)) return token;
    const closeGroup = AUTO_CLOSED_GROUPS.find((group) => group.includes(name));
    if (closeGroup) closeImplicit(closeGroup);
    else if (BLOCK_ELEMENTS.has(name)) closeImplicit(["p"]);
    const kept = depth < maxDepth;
    stack.push({ name, kept });
    if (kept) depth++;
    return kept ? token : "";
  });
}

export function classifyLink(href: string, text: string): PageKind[] {
  let path = href;
  try {
    path = new URL(href).pathname;
  } catch {
    /* relative */
  }
  const segments = path
    .toLowerCase()
    .split("/")
    .filter(Boolean)
    .map((s) => s.replace(/\.(html?|php|aspx?)$/, ""));
  const label = text.replace(/\s+/g, " ").trim();
  const shortLabel = label.length > 0 && label.length <= 40;
  // "/industries/legal" or "/blog/privacy-tips" are marketing pages about a topic, not the site's own policy.
  const topical = segments.findIndex((s) => TOPIC_SECTIONS.test(s));
  const policySegs = topical === -1 ? segments : segments.slice(0, topical);
  const kinds: PageKind[] = [];
  for (const r of KIND_RULES) {
    if (policySegs.some((s) => r.seg.test(s)) || (r.path && r.path.test(path)) || (shortLabel && topical === -1 && r.text.test(label))) kinds.push(r.kind);
  }
  return kinds;
}

function visibleText($: CheerioAPI): string {
  const $c = cheerio.load($.html());
  $c("script, style, noscript, template, svg, iframe, head").remove();
  const parts: string[] = [];
  $c("body")
    .find("*")
    .addBack()
    .contents()
    .each((_, node) => {
      if (node.type === "text") {
        const t = (node as unknown as { data: string }).data;
        if (t && t.trim()) parts.push(t.trim());
      }
    });
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

export function parsePage(res: FetchResult, kinds: PageKind[]): PageSnapshot {
  const $ = cheerio.load(boundedMarkupNesting(res.body));
  const base = res.finalUrl;
  const abs = (h: string | undefined) => {
    if (!h) return "";
    try {
      return new URL(h, base).toString();
    } catch {
      return "";
    }
  };

  const links: LinkInfo[] = [];
  $("a[href]").each((_, el) => {
    const raw = $(el).attr("href") ?? "";
    if (/^(javascript|mailto|tel|sms|data):/i.test(raw)) {
      if (/^mailto:/i.test(raw)) links.push({ href: raw, text: $(el).text().trim(), inFooter: $(el).closest("footer, [role=contentinfo], #footer, .footer").length > 0 });
      return;
    }
    const href = abs(raw);
    if (!href) return;
    const text = ($(el).text() || $(el).attr("aria-label") || $(el).attr("title") || "").replace(/\s+/g, " ").trim();
    links.push({ href, text, inFooter: $(el).closest("footer, [role=contentinfo], #footer, .footer, .site-footer").length > 0 });
  });

  const labelFor = new Map<string, string>();
  $("label[for]").each((_, el) => {
    labelFor.set($(el).attr("for") ?? "", $(el).text().trim());
  });

  const forms: FormInfo[] = [];
  const formEls = $("form").toArray();
  const collectFields = (els: ReturnType<typeof $>) => {
    const fields: FormField[] = [];
    els.each((_, el) => {
      const $el = $(el);
      const type = ($el.attr("type") ?? (tagOf(el) === "input" ? "text" : tagOf(el))).toLowerCase();
      if (["submit", "button", "reset", "image"].includes(type)) return;
      const id = $el.attr("id") ?? "";
      const wrapLabel = $el.closest("label").text().trim();
      const forLabel = id ? labelFor.get(id) ?? "" : "";
      const aria = $el.attr("aria-label") ?? "";
      const labelledBy = $el.attr("aria-labelledby");
      const lbText = labelledBy ? labelledBy.split(/\s+/).map((i) => $(`#${CSS_ESCAPE(i)}`).text().trim()).join(" ") : "";
      // A <label> whose text is supplied by CSS (content: attr(data-…-label), as in many toggle
      // switches) is announced by screen readers even though it's empty in the HTML.
      const labelEls = [...$el.closest("label").toArray(), ...(id ? $(`label[for="${CSS_ESCAPE(id)}"]`).toArray() : [])];
      const cssLabel = labelEls.some((l) => /\sdata-[\w-]*label[\w-]*="[^"]+"/i.test($.html(l) ?? "")) ? "(label text set by CSS)" : "";
      const label = (forLabel || wrapLabel || aria || lbText || $el.attr("title") || cssLabel).replace(/\s+/g, " ").trim();
      fields.push({
        tag: tagOf(el),
        type,
        name: ($el.attr("name") ?? "").toLowerCase(),
        id: id.toLowerCase(),
        autocomplete: ($el.attr("autocomplete") ?? "").toLowerCase(),
        placeholder: ($el.attr("placeholder") ?? "").toLowerCase(),
        label,
        hasLabel: !!label,
        checked: $el.is("[checked]") || $el.is("option[selected]"),
        hidden:
          type === "hidden" ||
          $el.is("[hidden]") ||
          $el.attr("aria-hidden") === "true" ||
          $el.closest('[hidden],[aria-hidden=true],[style*="display:none"],[style*="display: none"]').length > 0,
      });
    });
    return fields;
  };
  for (const f of formEls) {
    const $f = $(f);
    const after = $f.nextAll().slice(0, 2).text();
    forms.push({
      action: abs($f.attr("action") ?? res.finalUrl),
      method: ($f.attr("method") ?? "get").toLowerCase(),
      fields: collectFields($f.find("input, select, textarea")),
      text: `${$f.text()} ${after} ${$f.parent().text().slice(0, 1500)}`.replace(/\s+/g, " ").trim(),
      html: ($.html(f) ?? "").slice(0, 20_000),
    });
  }
  // Inputs rendered without a <form> element (common in SPAs): treat them as one pseudo-form.
  const loose = $("input, textarea, select").filter((_, el) => $(el).closest("form").length === 0);
  if (loose.length > 0) {
    const fields = collectFields(loose);
    if (fields.some((fl) => !fl.hidden)) {
      const context = loose
        .toArray()
        .map((el) => $(el).parent().parent().text())
        .join(" ");
      forms.push({ action: res.finalUrl, method: "js", fields, text: context.replace(/\s+/g, " ").trim().slice(0, 4000), html: "" });
    }
  }

  const scripts: PageSnapshot["scripts"] = [];
  $("script").each((_, el) => {
    const $el = $(el);
    const attrs = (el as unknown as { attribs: Record<string, string> }).attribs ?? {};
    const src = $el.attr("src");
    scripts.push({ src: src ? abs(src) : undefined, inline: src ? undefined : $el.html() ?? "", type: ($el.attr("type") ?? "").toLowerCase(), attrs });
  });

  const stylesheets = $("link[rel~='stylesheet'][href]")
    .toArray()
    .map((el) => abs($(el).attr("href")))
    .filter(Boolean);
  const inlineStyles = $("style")
    .toArray()
    .map((el) => $(el).html() ?? "")
    .join("\n");

  const images = $("img")
    .toArray()
    .map((el) => {
      const $el = $(el);
      return {
        src: abs($el.attr("src") ?? $el.attr("data-src") ?? ""),
        alt: $el.attr("alt"),
        role: $el.attr("role"),
        ariaHidden: $el.attr("aria-hidden") === "true" || $el.closest("[aria-hidden=true]").length > 0,
        width: $el.attr("width"),
        height: $el.attr("height"),
      };
    });

  const iframes = $("iframe[src]")
    .toArray()
    .map((el) => abs($(el).attr("src")))
    .filter(Boolean);

  const meta: Record<string, string> = {};
  $("meta").each((_, el) => {
    const k = ($(el).attr("name") ?? $(el).attr("property") ?? $(el).attr("http-equiv") ?? "").toLowerCase();
    if (k) meta[k] = $(el).attr("content") ?? "";
  });

  const text = visibleText($);
  return {
    url: res.url,
    finalUrl: res.finalUrl,
    status: res.status,
    headers: res.headers,
    setCookies: res.setCookies,
    html: res.body,
    text,
    textLower: text.toLowerCase(),
    title: $("title").first().text().trim(),
    kinds,
    links,
    forms,
    scripts,
    stylesheets,
    inlineStyles,
    images,
    iframes,
    meta,
    htmlLang: $("html").attr("lang") ?? undefined,
    ttfbMs: res.ttfbMs,
    bytes: res.bytes,
    $,
  };
}

function CSS_ESCAPE(id: string) {
  return id.replace(/([^a-zA-Z0-9_-])/g, "\\$1");
}

function tagOf(el: unknown): string {
  return ((el as { tagName?: string; name?: string }).tagName ?? (el as { name?: string }).name ?? "").toLowerCase();
}
