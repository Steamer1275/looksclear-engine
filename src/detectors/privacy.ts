import { finding, hasLinkOrPage, inJurisdiction, snippetAround, type ScanContext } from "../engine/context";
import type { FormInfo } from "../engine/page";
import { TRACKING_COOKIE, VENDORS_BY_ID } from "../vendors";
import type { DetectedVendor, Evidence } from "../types";
import type { Detector } from "./generic";

const MONTH = 30.44 * 86_400_000;

function policyText(ctx: ScanContext): string {
  return [ctx.policies.privacy?.textLower, ctx.policies.cookies?.textLower].filter(Boolean).join(" ");
}

function mentions(text: string, v: DetectedVendor): boolean {
  const aliases = v.policyAliases.length ? v.policyAliases : [v.name.toLowerCase()];
  return aliases.some((a) => a.trim().length > 1 && text.includes(a.trim().toLowerCase()));
}

/** Wording that describes a vendor's kind of service, which GDPR accepts in place of its name. */
const CATEGORY_WORDS: Partial<Record<string, RegExp>> = {
  ecommerce: /e-?commerce (platform|provider|service)|online (store|shop) (platform|provider)|(shop|store|website) platform|platform provider|hosting provider/,
  captcha: /captcha|spam (protection|prevention)|bot (protection|detection)|fraud (prevention|detection)/,
  analytics: /analytics (provider|service|tool|partner)s?|web analytics|website analytics/,
  reviews: /review (platform|provider|service|partner)s?|reviews? (collection|widget)/,
  payments: /payment (processor|provider|service)s?/,
  chat: /(live )?chat (provider|service|tool)s?|customer (support|service) (platform|tool|software|provider)s?/,
  email: /email (service|marketing|delivery) (provider|platform|service)s?|mailing (service|provider)s?/,
  video: /video (hosting|player|platform)/,
  advertising: /advertising (partner|network|provider)s?|ad (network|partner)s?/,
  session_replay: /session (replay|recording)|heat ?maps?|records? (how you|your) (use|interact)/,
};

/** Vendors that receive visitor data and so belong in a privacy policy. */
function dataVendors(ctx: ScanContext) {
  return ctx.vendors.filter((v) => !["consent", "cdn", "tag_manager"].includes(v.category));
}

function isSearchOrLogin(form: FormInfo): boolean {
  const names = form.fields.map((f) => `${f.name} ${f.id} ${f.type}`).join(" ");
  if (/\bsearch\b|\bq\b|\bs\b/.test(names) && form.fields.filter((f) => !f.hidden).length <= 2) return true;
  const hasPassword = form.fields.some((f) => f.type === "password");
  if (hasPassword && /log ?in|sign ?in|forgot/i.test(form.text) && !/sign ?up|create (an )?account|register/i.test(form.text)) return true;
  return false;
}

function collectsPersonalData(form: FormInfo): boolean {
  return form.fields.some(
    (f) => {
      if (f.hidden) return false;
      if (f.type === "email" || f.type === "tel") return true;
      const sig = `${f.name} ${f.id} ${f.autocomplete} ${f.label.toLowerCase()} ${f.placeholder}`;
      if (/website|web address|url|domain|company|ip address|search/.test(sig)) return false;
      return /e-?mail|phone|mobile|(first|last|full|given|family|your)?[ _-]?name|street|postcode|post code|zip|address-line|billing|shipping|date of birth/.test(sig);
    },
  );
}

/** A privacy link exists but its page didn't load, so policy-text checks can't be judged. */
function privacyUnread(ctx: ScanContext): boolean {
  return !ctx.policies.privacy && ctx.linkedKinds.has("privacy");
}

export const privacyDetectors: Record<string, Detector> = {
  "privacy.policy_missing": (ctx, rule) => {
    if (ctx.policies.privacy) return [];
    const linked = ctx.linkedKinds.get("privacy");
    if (linked && linked.status && linked.status < 400) return [];
    // A link that we couldn't load (timeout, or a help centre turning bots away) still shows a policy exists.
    if (linked && (!linked.status || [401, 403, 429].includes(linked.status))) {
      return [
        finding(rule, [{ url: linked.url, detail: linked.status ? `The privacy link returned HTTP ${linked.status} to our scanner.` : "The privacy link didn't load for our scanner." }], {
          severity: "low",
          confidence: 0.4,
          note: "There is a privacy link, but we couldn't read it. Open it in a browser to check it works.",
        }),
      ];
    }
    const ev: Evidence[] = linked
      ? [{ url: linked.url, detail: `A privacy link exists but returned HTTP ${linked.status}.` }]
      : [{ url: ctx.home.finalUrl, detail: `No privacy policy link found on ${ctx.pages.length} pages scanned.` }];
    const collects =
      dataVendors(ctx).some((v) => !["fonts", "captcha"].includes(v.category)) ||
      ctx.signals.accounts ||
      ctx.signals.commerce ||
      ctx.pages.some((p) => p.forms.some((f) => !isSearchOrLogin(f) && collectsPersonalData(f)));
    if (!collects) {
      return [
        finding(rule, ev, {
          severity: "medium",
          confidence: 0.7,
          note: "We didn't see forms, accounts or trackers, so the risk is lower. Server logs and hosting still process IP addresses, so a short policy is still recommended.",
        }),
      ];
    }
    return [finding(rule, ev, { confidence: linked ? 0.9 : 0.85 })];
  },

  "privacy.policy_not_on_home": (ctx, rule) => {
    if (!ctx.policies.privacy) return [];
    const onHome = ctx.home.links.some((l) => l.href && /privacy|datenschutz/i.test(`${l.href} ${l.text}`));
    if (onHome) return [];
    // A homepage link to a "Legal" / "Our policies" hub is a normal route to the privacy policy.
    const hub = ctx.home.links.find((l) => {
      let path = "";
      try {
        path = new URL(l.href ?? "", ctx.home.finalUrl).pathname;
      } catch {}
      return /^\/(legal|policies|our-policies|terms-and-policies|legal-hub)\/?$/i.test(path) || /^\s*(legal|policies|our policies|legal (info|information|hub))\s*$/i.test(l.text ?? "");
    });
    if (hub) {
      return [
        finding(rule, [{ url: ctx.policies.privacy.url, detail: `Not linked directly from the homepage; reachable via "${(hub.text || hub.href).trim().slice(0, 40)}".` }], {
          severity: "low",
          confidence: 0.5,
          note: "Linking a legal or policies page that lists the privacy policy is usually enough. A direct footer link is clearer.",
        }),
      ];
    }
    return [finding(rule, [{ url: ctx.policies.privacy.url, detail: "Found the policy, but not linked from the homepage." }])];
  },

  "privacy.policy_outdated": (ctx, rule) => {
    const doc = ctx.policies.privacy;
    if (!doc) return [];
    const maxAge = Number(rule.detection.params?.maxAgeMonths ?? 24);
    const date = doc.lastUpdated ?? (ctx.policyAnalysis?.lastUpdated ? new Date(ctx.policyAnalysis.lastUpdated) : null);
    if (!date || Number.isNaN(date.getTime())) {
      return [finding(rule, [{ url: doc.url, detail: "No 'last updated' or effective date found." }], {
        severity: "low",
        confidence: 0.45,
        note: "We didn't find a date on the page we read. It may be on a linked full policy page, or written in a format we don't recognise.",
      })];
    }
    const months = (Date.now() - date.getTime()) / MONTH;
    if (months > maxAge) {
      return [finding(rule, [{ url: doc.url, detail: `Last updated ${date.toISOString().slice(0, 10)} (about ${Math.round(months)} months ago).` }])];
    }
    return [];
  },

  "privacy.policy_template": (ctx, rule) => {
    const doc = ctx.policies.privacy;
    if (!doc) return [];
    const patterns = [
      /\[(your |the )?(company|business|website|site|app|name|date|email|address|country)[^\]]{0,30}\]/i,
      /\{\{\s*(company|site|business)[^}]*\}\}/i,
      /\binsert (your|company|business|date|name)\b/i,
      /lorem ipsum/i,
      /\b(company name here|yourwebsite\.com|www\.yourdomain\.com|your-email@)\b/i,
      /\bYOUR COMPANY NAME\b/,
    ];
    const ev: Evidence[] = [];
    // Cloudflare replaces addresses with "[email protected]" in the HTML; that's not a placeholder.
    const text = doc.text.replace(/\[email(&#160;|\s)protected\]/gi, "");
    for (const re of patterns) {
      const s = snippetAround(text, re, 50);
      if (s) ev.push({ url: doc.url, snippet: s });
    }
    if (ctx.policyAnalysis?.isGenericTemplate) {
      for (const r of ctx.policyAnalysis.templateReasons.slice(0, 2)) ev.push({ url: doc.url, detail: r });
    }
    const generator = snippetAround(doc.text, /(generated|created) (by|with|using) (termsfeed|freeprivacypolicy|privacypolicies\.com|privacy policy generator|getterms|app-privacy-policy-generator)/i, 40);
    if (generator) ev.push({ url: doc.url, snippet: generator, detail: "Generator boilerplate: check it was tailored." });
    if (!ev.length) return [];
    const strong = ev.some((e) => e.snippet && !e.detail);
    return [finding(rule, ev, { confidence: strong ? 0.9 : 0.5, severity: strong ? "medium" : "low" })];
  },

  "privacy.policy_elements": (ctx, rule) => {
    const doc = ctx.policies.privacy;
    const a = ctx.policyAnalysis;
    if (!doc || !a) return [];
    const LABELS: Record<string, string> = {
      dataCollected: "What personal data is collected",
      purposes: "Why it's used (purposes)",
      lawfulBasis: "Lawful basis for each purpose (UK/EU)",
      retention: "How long data is kept",
      rights: "People's rights and how to use them",
      contact: "Contact details for privacy questions",
      controllerIdentity: "Who the controller is (legal name)",
      internationalTransfers: "International transfers and safeguards",
      thirdParties: "Who data is shared with (recipients/processors)",
      complaintRight: "Right to complain to the ICO / a supervisory authority",
      usRights: "US state privacy rights (know, delete, correct, opt out)",
    };
    const relevant = Object.keys(LABELS).filter((k) => {
      if (k === "lawfulBasis" || k === "complaintRight" || k === "internationalTransfers") return inJurisdiction(ctx, "UK") || inJurisdiction(ctx, "EU");
      if (k === "usRights") return inJurisdiction(ctx, "US");
      return true;
    });
    const missing = relevant.filter((k) => a.elements[k] && !a.elements[k].present);
    if (!missing.length) return [];
    // Keyword checks can't reliably tell a missing section from different wording, so without AI
    // reading this is a prompt to check, not a confident finding.
    const severity = a.source !== "ai" ? "low" : missing.length >= 4 ? "high" : missing.length >= 2 ? "medium" : "low";
    return [
      finding(
        rule,
        missing.map((k) => ({ url: doc.url, detail: `Missing: ${LABELS[k]}` })),
        { severity, confidence: a.source === "ai" ? 0.85 : 0.5, note: a.source === "ai" ? "Read by AI. Please double-check." : "Checked by looking for keywords, so these sections may be present under different wording. Check them by hand." },
      ),
    ];
  },

  "privacy.undisclosed_vendors": (ctx, rule) => {
    const text = policyText(ctx);
    if (!ctx.policies.privacy) return [];
    const missing = dataVendors(ctx).filter((v) => !mentions(text, v));
    if (!missing.length) return [];
    // UK/EU GDPR lets a policy name "categories of recipients" instead of each company.
    const described = (v: DetectedVendor) => CATEGORY_WORDS[v.category]?.test(text) ?? false;
    const undescribed = missing.filter((v) => !described(v));
    const ev = [...undescribed, ...missing.filter((v) => described(v))].map((v) => ({ detail: `${v.name} (${v.category.replace("_", " ")})${described(v) ? ": not named, though the policy describes this kind of provider" : ""}`, url: v.evidence[0] }));
    if (!undescribed.length) {
      return [finding(rule, ev, { severity: "low", confidence: 0.5, note: "The policy describes these kinds of providers without naming them, which can be enough. Naming them is clearer." })];
    }
    const serious = undescribed.some((v) => ["advertising", "session_replay", "ai", "fingerprinting"].includes(v.category));
    return [finding(rule, ev, { severity: serious ? "high" : "medium", confidence: 0.8 })];
  },

  "privacy.no_dns_link": (ctx, rule) => {
    if (!inJurisdiction(ctx, "US")) return [];
    const sharing = ctx.vendors.filter((v) => ["advertising", "session_replay"].includes(v.category));
    if (!sharing.length) return [];
    const re = /(do not sell|don'?t sell|your privacy choices|do not share my|opt[- ]out of (sale|sharing|targeted))/i;
    if (re.test(ctx.allText) || ctx.home.links.some((l) => re.test(l.text))) return [];
    return [finding(rule, sharing.map((v) => ({ detail: `${v.name} detected` })), { confidence: 0.7 })];
  },

  "privacy.excessive_form_fields": (ctx, rule) => {
    const ev: Evidence[] = [];
    for (const page of ctx.pages) {
      for (const form of page.forms) {
        if (isSearchOrLogin(form)) continue;
        const visible = form.fields.filter((f) => !f.hidden);
        const sig = (f: (typeof visible)[number]) => `${f.name} ${f.id} ${f.autocomplete} ${f.label.toLowerCase()} ${f.placeholder}`;
        const hasEmail = visible.some((f) => f.type === "email" || /e-?mail/.test(sig(f)));
        if (!hasEmail) continue;
        const newsletter = /newsletter|subscribe|mailing list|waitlist|wait list|join the list/i.test(form.text) && visible.length <= 5;
        for (const f of visible) {
          const s = sig(f);
          if (/bday|birth|dob\b|date.?of.?birth/.test(s)) ev.push({ url: page.finalUrl, detail: `Asks for date of birth (${f.label || f.name || "field"})` });
          else if (/\bgender\b|\bsex\b/.test(s)) ev.push({ url: page.finalUrl, detail: `Asks for gender (${f.label || f.name || "field"})` });
          else if (newsletter && (f.type === "tel" || /phone|mobile/.test(s))) ev.push({ url: page.finalUrl, detail: "Newsletter signup asks for a phone number" });
        }
      }
    }
    return ev.length ? [finding(rule, ev, { confidence: 0.6 })] : [];
  },

  "privacy.form_no_notice": (ctx, rule) => {
    const ev: Evidence[] = [];
    for (const page of ctx.pages) {
      if (page.kinds.includes("privacy")) continue;
      for (const form of page.forms) {
        if (isSearchOrLogin(form) || !collectsPersonalData(form)) continue;
        const start = form.text ? page.text.indexOf(form.text.slice(0, 60)) : -1;
        const around = start >= 0 ? page.text.slice(Math.max(0, start - 300), start + form.text.length + 400) : form.text;
        const notice = /privacy|personal (data|information)|data protection|we('ll| will) (only )?use your|unsubscribe|terms/i.test(`${form.text} ${around}`) || /href="[^"]*privacy/i.test(form.html);
        if (!notice) ev.push({ url: page.finalUrl, detail: `Form with ${form.fields.filter((f) => !f.hidden).length} field(s) and no privacy wording nearby` });
      }
    }
    if (!ev.length) return [];
    // A privacy link elsewhere on the same page (usually the footer) may be enough; that's a judgement call.
    const linkedOnPage = ev.every((e) => ctx.pages.find((p) => p.finalUrl === e.url)?.links.some((l) => /privacy|datenschutz/i.test(`${l.href} ${l.text}`)));
    return [
      finding(rule, ev.slice(0, 5), linkedOnPage ? { confidence: 0.5, note: "The page does link to a privacy policy elsewhere (for example in the footer). A short notice by the form is clearer." } : { confidence: 0.65 }),
    ];
  },

  "privacy.sensitive_fields": (ctx, rule) => {
    const re = /health|medical|condition|symptom|diagnos|medication|allerg|pregnan|disabilit|biometric|fingerprint|face ?id|ethnic|\brace\b|religio|sexual|orientation|trade union|gps|precise location|\bssn\b|social security|national insurance|passport/;
    const ev: Evidence[] = [];
    for (const page of ctx.pages) {
      for (const form of page.forms) {
        // Checkboxes and long labels are consent or marketing text ("…the latest health tips…"),
        // not a question asking for sensitive data.
        const hits = form.fields.filter((f) => !f.hidden && f.type !== "checkbox" && f.type !== "radio" && re.test(`${f.name} ${f.id} ${f.label.length <= 40 ? f.label.toLowerCase() : ""} ${f.placeholder}`));
        if (!hits.length) continue;
        if (/explicit(ly)? consent|i (consent|agree) to [^.]{0,80}(health|sensitive|special)/i.test(form.text)) continue;
        ev.push({ url: page.finalUrl, detail: `Fields: ${hits.map((h) => h.label || h.name).slice(0, 4).join(", ")}` });
      }
    }
    return ev.length ? [finding(rule, ev, { confidence: 0.7 })] : [];
  },

  "privacy.no_deletion_route": (ctx, rule) => {
    if (!ctx.signals.accounts) return [];
    if (hasLinkOrPage(ctx, "deletion")) return [];
    const explicit = /(delete (your|my) account|account deletion|deleting your account|close your account|request (account )?deletion)/i.test(ctx.allText);
    if (explicit) return [];
    // For a website, explaining the right to erasure and how to use it is enough. Apps
    // without an in-app deletion route are covered by the app store rule (PLT-001).
    const rightMentioned = /(right to (erasure|delete|deletion|be forgotten)|erasure|\berase\b|erased|request (that we )?delet|ask us to delete|delet(e|ed|ion)\b[^.]{0,60}\b(personal )?(data|information|account)|(data|information)[^.]{0,40}\bdeleted\b)/i.test(ctx.allText);
    if (rightMentioned) return [];
    if (privacyUnread(ctx)) {
      return [
        finding(rule, [{ url: ctx.home.finalUrl, detail: "No account or data deletion route found. The privacy policy didn't load for our scanner, so we couldn't check it." }], {
          severity: "low",
          confidence: 0.4,
          note: "Privacy policies usually explain how to have data deleted. Check yours does.",
        }),
      ];
    }
    // We read one privacy page at most; rights are often explained on a linked page.
    return [
      finding(rule, [{ url: ctx.home.finalUrl, detail: "No account or data deletion route found, and the privacy policy we read doesn't explain how to have data deleted." }], {
        confidence: 0.5,
      }),
    ];
  },

  "privacy.no_ico_reference": (ctx, rule) => {
    if (!inJurisdiction(ctx, "UK") || !ctx.policies.privacy || !ctx.signals.ukBusiness) return [];
    if (/\b(ico|information commissioner)/i.test(ctx.allText) || /\bZ[A-Z]\d{7}\b/.test(ctx.allText.toUpperCase())) return [];
    return [finding(rule, [{ url: ctx.policies.privacy.url, detail: "No ICO registration number or reference found." }], { confidence: 0.5 })];
  },

  "privacy.no_representative": (ctx, rule) => {
    const based = ctx.q.basedIn;
    const sells = ctx.q.sellsTo ?? [];
    if (!based || !ctx.policies.privacy) return [];
    const needUk = based !== "UK" && sells.includes("UK");
    const needEu = based !== "EU" && sells.includes("EU");
    if (!needUk && !needEu) return [];
    if (/\brepresentative\b/i.test(ctx.policies.privacy.text)) return [];
    const ev: Evidence[] = [];
    if (needUk) ev.push({ detail: "You sell to the UK from outside it: a UK representative (Art. 27 UK GDPR) may be needed." });
    if (needEu) ev.push({ detail: "You sell to the EU from outside it: an EU representative (Art. 27 GDPR) may be needed." });
    return [finding(rule, ev, { confidence: 0.6 })];
  },
};

// ---------------------------------------------------------------------------
// Cookies & tracking
// ---------------------------------------------------------------------------


function consentVendor(ctx: ScanContext) {
  return ctx.vendors.find((v) => v.category === "consent");
}

/** A consent tool was detected, or our browser actually used a banner's accept/reject buttons. */
function hasConsentMechanism(ctx: ScanContext) {
  return !!consentVendor(ctx) || ctx.consentStates.some((s) => (s.state === "accept_all" || s.state === "reject_all") && s.ok);
}

function trackingVendors(ctx: ScanContext) {
  return ctx.vendors.filter((v) => VENDORS_BY_ID[v.id]?.needsConsent && !VENDORS_BY_ID[v.id]?.essential);
}

const STATE_LABEL: Record<string, string> = {
  reject_all: "after \"Reject all\" was clicked",
  customise: "after every optional category was switched off and saved",
  reload_after_reject: "on reload after rejecting",
};

export const cookieDetectors: Record<string, Detector> = {
  "cookies.trackers_after_reject": (ctx, rule) => {
    if (!inJurisdiction(ctx, "UK") && !inJurisdiction(ctx, "EU")) return [];
    const states = ctx.consentStates.filter((s) => s.ok && s.state in STATE_LABEL);
    const ev: Evidence[] = [];
    const vendors = new Set<string>();
    let cookies = 0;
    for (const s of states) {
      for (const t of s.trackers) {
        if (ev.length < 8 && !ev.some((e) => e.detail?.startsWith(t.name) && e.detail.endsWith(STATE_LABEL[s.state]))) ev.push({ url: t.url, detail: `${t.name} sent a request ${STATE_LABEL[s.state]}` });
        vendors.add(t.vendorId);
      }
      for (const c of s.cookies) {
        cookies++;
        if (ev.length < 8) ev.push({ detail: `Cookie "${c}" was set ${STATE_LABEL[s.state]}` });
      }
    }
    if (!ev.length) return [];
    const googleOnly = !cookies && [...vendors].every((v) => v === "ga4" || v === "gtm" || v === "google-ads");
    return [
      finding(rule, ev, {
        confidence: googleOnly ? 0.55 : 0.95,
        severity: googleOnly ? "medium" : rule.severity,
        note: googleOnly
          ? "Only Google tags were seen and no tracking cookies were set, which may be Consent Mode sending cookieless pings. Check this is configured as you intend."
          : "Observed in a fresh browser profile after using your cookie banner's own buttons.",
      }),
    ];
  },
  "cookies.choice_not_remembered": (ctx, rule) => {
    const shown = ctx.consentStates.filter((s) => s.ok && s.bannerShown && (s.state === "reload_after_reject" || s.state === "reload_after_accept"));
    if (!shown.length) return [];
    return [
      finding(
        rule,
        shown.map((s) => ({ url: ctx.home.finalUrl, detail: `The cookie banner showed again on reload after choosing "${s.state === "reload_after_reject" ? "reject" : "accept"}"` })),
        { confidence: 0.6, note: "Some banners re-open for automated browsers; check this in a normal browser." },
      ),
    ];
  },
  "cookies.trackers_before_consent": (ctx, rule) => {
    if (!inJurisdiction(ctx, "UK") && !inJurisdiction(ctx, "EU")) return [];
    if (ctx.browser) {
      const fired = ctx.vendors.filter((v) => v.firedBeforeConsent && VENDORS_BY_ID[v.id]?.needsConsent && !VENDORS_BY_ID[v.id]?.essential);
      const cookies = ctx.browser.cookies.filter((c) => TRACKING_COOKIE.test(c.name));
      if (!fired.length && !cookies.length) return [];
      const ev: Evidence[] = [
        ...fired.map((v) => ({ detail: `${v.name} sent requests on first load`, url: v.evidence[0] })),
        ...cookies.slice(0, 6).map((c) => ({ detail: `Cookie "${c.name}" set by ${c.domain} before any choice` })),
      ];
      const consentModeOnly = fired.length > 0 && !cookies.length && fired.every((v) => v.id === "ga4" || v.id === "gtm" || v.id === "google-ads");
      return [
        finding(rule, ev, {
          confidence: consentModeOnly ? 0.55 : 0.95,
          severity: consentModeOnly ? "medium" : "critical",
          note: consentModeOnly ? "Google tags fired but set no cookies, which may be Consent Mode sending cookieless pings. Check this is configured as you intend." : "Observed by loading the page in a real browser without clicking anything.",
        }),
      ];
    }
    // Static fallback: executable tracker tags in the HTML with no consent tool present.
    if (consentVendor(ctx)) return [];
    const executable = trackingVendors(ctx).filter((v) => v.evidence.some((e) => !e.startsWith("inline-gated")));
    if (!executable.length) return [];
    return [
      finding(rule, executable.map((v) => ({ detail: `${v.name} loads in the page source with no consent tool`, url: v.evidence[0] })), {
        confidence: 0.6,
        severity: "high",
        note: "Inferred from the page source (no browser was available for this scan).",
      }),
    ];
  },

  "cookies.no_banner": (ctx, rule) => {
    if (!inJurisdiction(ctx, "UK") && !inJurisdiction(ctx, "EU")) return [];
    const trackers = trackingVendors(ctx);
    if (!trackers.length) return [];
    if (consentVendor(ctx)) return [];
    if (ctx.browser?.consent.found) return [];
    if (!ctx.browser && /cookie/i.test(ctx.home.html) && /(accept|reject|consent)/i.test(ctx.home.html)) return [];
    const ev = trackers.map((v) => ({ detail: `${v.name} (${v.category.replace("_", " ")})` }));
    if (ctx.browser) {
      // In a real browser we can see whether anything actually tracked visitors on load.
      const fired = trackers.some((v) => v.firedBeforeConsent);
      const trackingCookies = ctx.browser.cookies.some((c) => TRACKING_COOKIE.test(c.name));
      if (!fired && !trackingCookies) {
        return [finding(rule, ev, { severity: "medium", confidence: 0.45, note: "These tools are in your code but didn't run when we loaded the page. Some sites only show a banner (and load trackers) to visitors in certain countries." })];
      }
      return [finding(rule, ev, { confidence: 0.9 })];
    }
    return [finding(rule, ev, { confidence: 0.6 })];
  },

  "cookies.no_reject": (ctx, rule) => {
    const c = ctx.browser?.consent;
    if (!c?.found) return [];
    if (!c.hasAccept) return [];
    if (!c.hasReject) {
      return [finding(rule, [{ detail: `Banner buttons: ${c.buttons.map((b) => `"${b.text}"`).join(", ") || "(none labelled)"}`, snippet: c.text.slice(0, 200) }], { confidence: 0.85 })];
    }
    if (!c.rejectAsProminent) {
      return [finding(rule, [{ detail: "A reject option exists but looks less prominent than 'Accept'.", snippet: c.buttons.map((b) => `${b.text}${b.prominent ? " (filled)" : ""}`).join(" · ") }], { severity: "medium", confidence: 0.6 })];
    }
    return [];
  },

  "cookies.implied_consent": (ctx, rule) => {
    const ev: Evidence[] = [];
    // Only about cookies: "By continuing, you agree to our terms" on a signup form isn't cookie consent.
    const re = /by (continuing|using|browsing|staying|scrolling)[^.]{0,60}(you (agree|accept|consent)|we('ll| will) assume)[^.]{0,80}/i;
    for (const page of ctx.pages) {
      const m = page.text.match(re);
      if (!m || !/cookie|tracking|analytics/i.test(m[0])) continue;
      const s = snippetAround(page.text, re, 40);
      if (s) ev.push({ url: page.finalUrl, snippet: s });
    }
    const pre = ctx.browser?.consent.preTicked ?? [];
    for (const p of pre) ev.push({ detail: `Pre-ticked in the banner: ${p}` });
    return ev.length ? [finding(rule, ev, { confidence: 0.75 })] : [];
  },

  "cookies.policy_missing": (ctx, rule) => {
    const needs = trackingVendors(ctx).length > 0 || (ctx.browser?.cookies.some((c) => TRACKING_COOKIE.test(c.name)) ?? false);
    if (!needs) return [];
    if (ctx.policies.cookies || hasLinkOrPage(ctx, "cookies")) return [];
    const mentions = ctx.policies.privacy?.textLower.match(/cookie/g)?.length ?? 0;
    if (mentions >= 4) return [];
    if (privacyUnread(ctx)) {
      return [
        finding(rule, [{ url: ctx.home.finalUrl, detail: "Trackers present and no cookie policy link found. The privacy policy didn't load for our scanner, so we couldn't check whether it covers cookies." }], {
          severity: "low",
          confidence: 0.4,
        }),
      ];
    }
    return [
      finding(rule, [{ url: ctx.home.finalUrl, detail: "Trackers present, no cookie policy found and the privacy policy barely mentions cookies." }], {
        // The page we read may be a privacy overview that links on to the full cookie notice.
        confidence: mentions > 0 ? 0.5 : 0.75,
      }),
    ];
  },

  "cookies.policy_mismatch": (ctx, rule) => {
    const doc = ctx.policies.cookies;
    if (!doc) return [];
    const missing = trackingVendors(ctx).filter((v) => v.category !== "tag_manager" && !mentions(doc.textLower, v));
    return missing.length ? [finding(rule, missing.map((v) => ({ url: doc.url, detail: `${v.name} isn't listed` })), { confidence: 0.75 })] : [];
  },

  "cookies.session_replay": (ctx, rule) => {
    const replay = ctx.vendors.filter((v) => v.category === "session_replay");
    if (!replay.length) return [];
    const formPages = ctx.pages.filter((p) => p.forms.some((f) => f.fields.some((fl) => !fl.hidden)));
    return [
      finding(
        rule,
        [...replay.map((v) => ({ detail: `${v.name} detected`, url: v.evidence[0] })), ...formPages.slice(0, 3).map((p) => ({ url: p.finalUrl, detail: "Page with form fields that could be recorded" }))],
        { severity: formPages.length ? "high" : "medium", confidence: 0.9 },
      ),
    ];
  },

  "cookies.ad_pixels": (ctx, rule) => {
    const pixels = ctx.vendors.filter((v) => v.category === "advertising");
    if (!pixels.length) return [];
    // If a real browser load shows the pixels waited for consent, this is fine.
    if (ctx.browser && hasConsentMechanism(ctx) && pixels.every((p) => !p.firedBeforeConsent)) return [];
    const ev = pixels.map((v) => ({ detail: `${v.name}${v.firedBeforeConsent ? " sent requests before consent" : ""}`, url: v.evidence[0] }));
    const adCookies = ctx.browser?.cookies.some((c) => /^(_fbp|_fbc|_gcl_|_ttp|_uet|_pin_unauth|_rdt_uuid|_scid|IDE|test_cookie|MUID|li_)/i.test(c.name)) ?? false;
    const googleOnly = pixels.every((p) => p.id === "google-ads");
    if (ctx.browser && hasConsentMechanism(ctx) && googleOnly && !adCookies) {
      return [finding(rule, ev, { severity: "medium", confidence: 0.5, note: "Google Ads sent requests but set no ad cookies, which usually means Consent Mode is on. Check it's set to 'denied' by default." })];
    }
    return [finding(rule, ev, { confidence: 0.85 })];
  },

  "cookies.fingerprinting": (ctx, rule) => {
    const ev: Evidence[] = ctx.vendors.filter((v) => v.category === "fingerprinting").map((v) => ({ detail: `${v.name} detected`, url: v.evidence[0] }));
    for (const a of ctx.assets.filter((x) => x.kind === "js")) {
      if (/OfflineAudioContext[\s\S]{0,400}createDynamicsCompressor/.test(a.content) || /toDataURL\(\)[\s\S]{0,200}(murmur|fingerprint|x64hash)/i.test(a.content)) {
        ev.push({ url: a.url, detail: "Canvas or audio fingerprinting code" });
      }
    }
    return ev.length ? [finding(rule, ev, { confidence: 0.7 })] : [];
  },
};

// ---------------------------------------------------------------------------
// AI
// ---------------------------------------------------------------------------

const AI_DISCLOSURE = /(we use (ai|artificial intelligence|machine learning)|ai[- ]generated|generated (by|with|using) (ai|artificial)|powered by (ai|openai|gpt|claude|anthropic|gemini|llms?)|ai disclosure|use of (ai|artificial intelligence)|large language models?|ai (features?|assistant|model|chatbot)s?\b|responses are generated|artificial intelligence)/i;

function aiVendors(ctx: ScanContext) {
  return ctx.vendors.filter((v) => v.category === "ai" || (v.category === "chat" && VENDORS_BY_ID[v.id]?.aiCapable));
}

export const aiDetectors: Record<string, Detector> = {
  "ai.undisclosed_ai": (ctx, rule) => {
    const direct = ctx.vendors.filter((v) => v.category === "ai");
    if (!direct.length && !ctx.q.usesAI) return [];
    if (hasLinkOrPage(ctx, "ai") || AI_DISCLOSURE.test(ctx.allText)) return [];
    const ev: Evidence[] = direct.map((v) => ({ detail: `${v.name} detected`, url: v.evidence[0] }));
    if (ctx.q.usesAI) ev.push({ detail: "Questionnaire: the product uses AI" });
    return [finding(rule, ev, { confidence: 0.75 })];
  },

  "ai.chatbot_no_disclosure": (ctx, rule) => {
    const bots = aiVendors(ctx).filter((v) => v.category === "chat" || ["chatbase", "voiceflow", "botpress", "elevenlabs-convai"].includes(v.id));
    if (!bots.length) return [];
    if (/(ai assistant|ai chat|chat with (our )?ai|virtual assistant|chatbot|you'?re (talking|chatting) (to|with) (an )?(ai|bot))/i.test(ctx.allText)) return [];
    const dedicated = bots.some((b) => b.category === "ai");
    return [
      finding(rule, bots.map((v) => ({ detail: `${v.name} chat widget`, url: v.evidence[0] })), {
        confidence: dedicated ? 0.7 : 0.4,
        note: "We can't read the widget's own greeting from outside. If it already says it's an AI assistant, you can mark this resolved.",
      }),
    ];
  },

  "ai.no_crisis_signposting": (ctx, rule) => {
    const wellbeing = /(mental health|therapy|therapist|wellbeing|well-being|ai companion|emotional support|anxiety|depression|counsell?ing|mood)/i.test(ctx.marketingText);
    if (!(ctx.signals.ai && (wellbeing || ctx.q.healthData))) return [];
    if (/(samaritans|\b988\b|crisis (line|text|support)|helpline|116 ?123|emergency services|suicide|call 999|call 911|shout 85258)/i.test(ctx.allText)) return [];
    return [finding(rule, [{ url: ctx.home.finalUrl, detail: "AI features in a wellbeing or health context, with no crisis signposting found." }], { confidence: 0.65 })];
  },

  "ai.unlabelled_generated_media": (ctx, rule) => {
    const re = /(midjourney|dall-?e|stable-?diffusion|ai-generated|leonardo\.ai|firefly|generated-image|sdxl|flux-?(pro|dev|schnell)|ideogram|replicate\.delivery)/i;
    const imgs = ctx.pages.flatMap((p) => p.images.filter((i) => re.test(i.src) || re.test(i.alt ?? "")).map((i) => ({ url: p.finalUrl, detail: i.src.slice(0, 140) })));
    if (!imgs.length) return [];
    if (/(ai[- ]generated (image|illustration|photo)|image (generated|created) (with|by|using) ai)/i.test(ctx.allText)) return [];
    return [finding(rule, imgs.slice(0, 5), { confidence: 0.5 })];
  },

  "ai.ai_vendor_not_in_policy": (ctx, rule) => {
    const doc = ctx.policies.privacy;
    if (!doc) return [];
    const ai = aiVendors(ctx).filter((v) => v.category === "ai");
    const missing = ai.filter((v) => !mentions(doc.textLower, v));
    if (!missing.length) return [];
    return [finding(rule, missing.map((v) => ({ detail: `${v.name} isn't named in the privacy policy`, url: v.evidence[0] })), { confidence: 0.8 })];
  },

  "ai.automated_decisions": (ctx, rule) => {
    // "Missed payments may affect your credit score" (BNPL small print) and "check your eligibility" quizzes aren't automated decisions.
    const re = ctx.signals.ai
      ? /(instant(ly)? (approv|decision)|automated decision|ai (decides|determines|scores?|screens?)|credit (decision|scoring)|eligibility decision|automatically (approve|reject|screen))/i
      : /(instant(ly)? (approv|decision)|automated decision|ai (decides|determines|scores?|screens?)|automatically (approve|reject|screen))/i;
    const textHit = snippetAround(ctx.marketingText, re, 60);
    if (!textHit && !ctx.q.automatedDecisions) return [];
    if (/(human review|human (oversight|intervention)|request a (manual )?review|appeal (the|a|this) decision)/i.test(ctx.allText)) return [];
    const ev: Evidence[] = [];
    if (textHit) ev.push({ url: ctx.home.finalUrl, snippet: textHit });
    if (ctx.q.automatedDecisions) ev.push({ detail: "Questionnaire: the product makes automated decisions about people" });
    return [finding(rule, ev, { confidence: 0.55 })];
  },
};
