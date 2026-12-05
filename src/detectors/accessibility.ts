import { finding, hasLinkOrPage, inJurisdiction, type ScanContext } from "../engine/context";
import type { Evidence } from "../types";
import type { Detector } from "./generic";

/** Pages on the scanned host: a help centre on another subdomain is a different site to fix. */
function ownPages(ctx: ScanContext) {
  const key = (u: string) => {
    try {
      return new URL(u).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  };
  const home = key(ctx.home.finalUrl);
  return ctx.pages.filter((p) => key(p.finalUrl) === home);
}

function axeViolations(ctx: ScanContext, ids: string[]) {
  return (ctx.browser?.axe ?? []).filter((v) => ids.includes(v.id));
}

function axeEvidence(ctx: ScanContext, ids: string[]): Evidence[] {
  return axeViolations(ctx, ids).flatMap((v) => v.nodes.slice(0, 4).map((n) => ({ url: ctx.home.finalUrl, snippet: n.html, detail: `${v.help} (${v.count} element${v.count === 1 ? "" : "s"})` })));
}

export const accessibilityDetectors: Record<string, Detector> = {
  "accessibility.axe": (ctx, rule) => {
    const ids = (rule.detection.params?.axeRules as string[]) ?? [];
    const ev = axeEvidence(ctx, ids);
    return ev.length ? [finding(rule, ev, { confidence: 0.9, note: "Found by axe-core on the homepage." })] : [];
  },

  "accessibility.img_alt": (ctx, rule) => {
    const ev: Evidence[] = [];
    let total = 0;
    for (const p of ownPages(ctx)) {
      const missing = p.images.filter((i) => i.alt === undefined && !i.ariaHidden && i.role !== "presentation" && i.role !== "none" && !(i.width === "1" && i.height === "1") && i.src);
      total += missing.length;
      for (const i of missing.slice(0, 2)) ev.push({ url: p.finalUrl, detail: i.src.split("?")[0].slice(-90) });
    }
    if (!total && ctx.browser) ev.push(...axeEvidence(ctx, ["image-alt", "role-img-alt"]));
    if (!ev.length) return [];
    return [finding(rule, ev.slice(0, 6), { confidence: 0.9, severity: total > 10 ? "high" : "medium", note: total ? `${total} image(s) without an alt attribute across the pages scanned.` : undefined })];
  },

  "accessibility.form_labels": (ctx, rule) => {
    const ev: Evidence[] = [];
    for (const p of ownPages(ctx)) {
      for (const f of p.forms) {
        for (const fl of f.fields) {
          if (fl.hidden || ["hidden", "submit", "button"].includes(fl.type)) continue;
          // reCAPTCHA / hCaptcha / Turnstile response fields are hidden by the widget's own CSS.
          if (/^(g-recaptcha|h-captcha|cf-turnstile)-response$/.test(fl.name)) continue;
          if (!fl.hasLabel) ev.push({ url: p.finalUrl, detail: `<${fl.tag}${fl.type ? ` type="${fl.type}"` : ""}${fl.name ? ` name="${fl.name}"` : ""}>${fl.placeholder ? ` (placeholder "${fl.placeholder}" only)` : ""}` });
        }
      }
    }
    if (!ev.length && ctx.browser) ev.push(...axeEvidence(ctx, ["label", "select-name"]));
    return ev.length ? [finding(rule, ev.slice(0, 8), { confidence: 0.85 })] : [];
  },

  "accessibility.html_lang": (ctx, rule) => (ctx.home.htmlLang ? [] : [finding(rule, [{ url: ctx.home.finalUrl, detail: "<html> has no lang attribute" }], { confidence: 0.95 })]),

  "accessibility.skip_link": (ctx, rule) => {
    const $ = ctx.home.$;
    const hasMain = $("main, [role=main]").length > 0;
    const hasSkip = $("a[href^='#']")
      .toArray()
      .some((a) => /skip/i.test($(a).text()));
    if (hasMain || hasSkip) return [];
    return [finding(rule, [{ url: ctx.home.finalUrl, detail: "No <main> landmark and no skip link" }], { confidence: 0.85 })];
  },

  "accessibility.focus_removed": (ctx, rule) => {
    const css = [...ownPages(ctx).map((p) => ({ url: p.finalUrl, c: p.inlineStyles })), ...ctx.assets.filter((a) => a.kind === "css").map((a) => ({ url: a.url, c: a.content }))];
    const all = css.map((x) => x.c).join("\n");
    if (/:focus-visible/.test(all)) return [];
    const re = /(:focus|\*|a|button|input)[^{}]{0,80}\{[^}]*outline\s*:\s*(none|0)\s*[;}]/i;
    const hit = css.find((x) => re.test(x.c));
    if (!hit) return [];
    const m = hit.c.match(re)?.[0] ?? "";
    // NHS.UK-style buttons drop the outline but restyle :focus with a background or shadow instead.
    const replaced = /:focus[^{}]{0,80}\{[^}]*(outline\s*:\s*(?!none|0\s*[;}])[^;}]+|box-shadow\s*:\s*(?!none)[^;}]+|background(-color)?\s*:|border(-color|-bottom)?\s*:|text-decoration\s*:)/i.test(all);
    if (replaced) {
      return [finding(rule, [{ url: hit.url, snippet: m.slice(0, 160) }], {
        severity: "low",
        confidence: 0.45,
        note: "Other :focus rules add a background, border or shadow, which may replace the outline. Tab through the page to check.",
      })];
    }
    return [finding(rule, [{ url: hit.url, snippet: m.slice(0, 160) }], { confidence: 0.6 })];
  },

  "accessibility.video_captions": (ctx, rule) => {
    const ev: Evidence[] = [];
    for (const p of ownPages(ctx)) {
      p.$("video").each((_, el) => {
        const v = p.$(el);
        // Muted background loops without controls have no audio to caption.
        const decorative = v.is("[muted]") && (v.is("[autoplay]") || v.is("[loop]") || !v.is("[controls]"));
        if (!decorative && v.find("track[kind=captions], track[kind=subtitles]").length === 0) ev.push({ url: p.finalUrl, detail: `<video${v.attr("src") ? ` src="${String(v.attr("src")).slice(-60)}"` : ""}> with no captions track` });
      });
    }
    return ev.length ? [finding(rule, ev.slice(0, 4), { confidence: 0.7 })] : [];
  },

  "accessibility.autoplay": (ctx, rule) => {
    const ev: Evidence[] = [];
    for (const p of ownPages(ctx)) {
      p.$("video[autoplay]:not([muted]), audio[autoplay]").each((_, el) => {
        ev.push({ url: p.finalUrl, detail: `<${el.tagName} autoplay> with sound` });
      });
    }
    return ev.length ? [finding(rule, ev.slice(0, 3), { confidence: 0.85 })] : [];
  },

  "accessibility.captcha": (ctx, rule) => {
    const cap = ctx.vendors.filter((v) => v.id === "recaptcha" || v.id === "hcaptcha");
    if (!cap.length) return [];
    const v3 = ctx.pages.some((p) => p.scripts.some((s) => s.src && /recaptcha\/api\.js\?[^"]*render=(?!explicit)/.test(s.src)));
    if (v3 && cap.every((c) => c.id === "recaptcha")) return [];
    return [finding(rule, cap.map((c) => ({ detail: `${c.name} detected` })), { confidence: 0.6 })];
  },

  "accessibility.statement_missing": (ctx, rule) => {
    if (hasLinkOrPage(ctx, "accessibility") || /accessibility statement/i.test(ctx.allText)) return [];
    // Required for UK/EU public bodies, and for EU online shops under the Accessibility Act; for others it's good practice.
    if (ctx.signals.publicSector) return [finding(rule, [{ url: ctx.home.finalUrl, detail: "No accessibility statement linked" }], { confidence: 0.85 })];
    if (ctx.signals.commerce && inJurisdiction(ctx, "EU")) return [finding(rule, [{ url: ctx.home.finalUrl, detail: "No accessibility statement linked" }], { confidence: 0.6 })];
    return [finding(rule, [{ url: ctx.home.finalUrl, detail: "No accessibility statement linked" }], { confidence: 0.5, note: "Only public bodies and EU online shops must publish one; for other sites it's good practice." })];
  },

  "accessibility.empty_controls": (ctx, rule) => {
    const ev: Evidence[] = [];
    for (const p of ownPages(ctx).slice(0, 6)) {
      const $ = p.$;
      $("a[href], button").each((_, el) => {
        const $el = $(el);
        if ($el.closest("[aria-hidden=true]").length) return;
        const name = `${$el.text()} ${$el.attr("aria-label") ?? ""} ${$el.attr("title") ?? ""} ${$el.find("img[alt]").attr("alt") ?? ""} ${$el.find("[aria-label]").attr("aria-label") ?? ""} ${$el.find("title").text()}`.trim();
        if (!name && !$el.attr("aria-labelledby") && ev.length < 6) ev.push({ url: p.finalUrl, snippet: ($.html(el) ?? "").slice(0, 140) });
      });
    }
    if (!ev.length && ctx.browser) ev.push(...axeEvidence(ctx, ["button-name", "link-name"]));
    return ev.length ? [finding(rule, ev, { confidence: 0.8 })] : [];
  },

  "accessibility.zoom_disabled": (ctx, rule) => {
    const vp = ctx.home.meta["viewport"] ?? "";
    const blocked = /user-scalable\s*=\s*(no|0)/i.test(vp) || /maximum-scale\s*=\s*(1(\.0)?|0?\.\d+)\b/i.test(vp);
    return blocked ? [finding(rule, [{ url: ctx.home.finalUrl, snippet: `<meta name="viewport" content="${vp}">` }], { confidence: 0.95 })] : [];
  },

  "accessibility.pdfs": (ctx, rule) => {
    // Only this site's own PDFs; a link to someone else's report isn't theirs to fix.
    const own = (u: string) => {
      try {
        const h = new URL(u).hostname.replace(/^www\./, "");
        const site = ctx.hostname.replace(/^www\./, "");
        return h === site || h.endsWith(`.${site}`) || site.endsWith(`.${h}`);
      } catch {
        return false;
      }
    };
    const pdfs = [...new Set(ctx.pages.flatMap((p) => p.links.filter((l) => /\.pdf(\?|$)/i.test(l.href) && own(l.href)).map((l) => l.href)))];
    return pdfs.length ? [finding(rule, pdfs.slice(0, 4).map((u) => ({ url: u })), { confidence: 0.5, note: `${pdfs.length} PDF link(s). We don't open PDFs, so check them manually.` })] : [];
  },

  "accessibility.ada_ecommerce": (ctx, rule) => {
    if (!ctx.signals.commerce || !ctx.signals.physicalGoods || ctx.signals.b2b || !inJurisdiction(ctx, "US")) return [];
    const a11y = ctx.priorFindings.filter((f) => f.ruleId.startsWith("ACC-") && f.ruleId !== "ACC-015" && f.ruleId !== "ACC-011" && f.ruleId !== "ACC-014");
    if (a11y.length < 2) return [];
    return [finding(rule, [{ detail: `${a11y.length} accessibility issues found on a site that sells online` }], { confidence: 0.7 })];
  },
};

export const siteHealthDetectors: Record<string, Detector> = {
  "site_health.broken_policy_links": (ctx, rule) =>
    ctx.brokenLinks.length ? [finding(rule, ctx.brokenLinks.map((b) => ({ url: b.url, detail: `${b.kind} link returned HTTP ${b.status}` })), { confidence: 0.95 })] : [],

  "site_health.console_errors": (ctx, rule) => {
    const errs = (ctx.browser?.consoleErrors ?? []).filter((e) => !/Failed to load resource|ERR_BLOCKED_BY_CLIENT|ERR_FAILED|net::ERR_ABORTED|favicon|Content Security Policy|Permissions policy violation|Refused to (load|execute|apply|frame|connect)|third-party cookie|deprecat/i.test(e));
    return errs.length ? [finding(rule, errs.slice(0, 5).map((e) => ({ snippet: e })), { confidence: 0.7 })] : [];
  },

  "site_health.slow": (ctx, rule) => {
    const ev: Evidence[] = [];
    if (ctx.home.ttfbMs > 1800) ev.push({ detail: `Server took ${(ctx.home.ttfbMs / 1000).toFixed(1)}s to respond` });
    if (ctx.home.bytes > 2_500_000) ev.push({ detail: `Homepage HTML is ${(ctx.home.bytes / 1_000_000).toFixed(1)} MB` });
    if (ctx.browser && ctx.browser.loadMs > 12_000) ev.push({ detail: `Full load took ${(ctx.browser.loadMs / 1000).toFixed(1)}s` });
    return ev.length ? [finding(rule, ev, { confidence: 0.6 })] : [];
  },

  "site_health.viewport": (ctx, rule) => (ctx.home.meta["viewport"] || ctx.mobileViewport ? [] : [finding(rule, [{ url: ctx.home.finalUrl, detail: "No viewport meta tag" }], { confidence: 0.95 })]),

  "site_health.home_status": (ctx, rule) => {
    if (ctx.home.status < 400) return [];
    const ev = [{ url: ctx.home.finalUrl, detail: `HTTP ${ctx.home.status}` }];
    // A full page (navigation, many links) served with an error code is usually how the site answers
    // bots or this region; visitors may well get a 200.
    if (ctx.home.links.length >= 30) {
      return [finding(rule, ev, { confidence: 0.45, note: "The page itself loaded normally, so this status may only be sent to automated scanners. Check it in a browser." })];
    }
    return [finding(rule, ev, { confidence: 0.95 })];
  },
};
