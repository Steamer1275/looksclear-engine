import { finding, hasLinkOrPage, inJurisdiction, pageOfKind, snippetAround, type ScanContext } from "../engine/context";
import { registrableDomain } from "../engine/net";
import type { Evidence } from "../types";
import type { Detector } from "./generic";

const ENTITY = /\b(ltd|limited|llp|plc|llc|l\.l\.c\.|inc\b|inc\.|incorporated|gmbh|s\.a\.r\.l|sarl|b\.v\.|pty|corp\b|corporation|cic|ug \(haftungsbeschränkt\))/i;
const UK_POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/;
const US_ADDRESS = /\b\d{1,5}\s+[A-Za-z0-9 .]+\b(street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|suite|lane|ln|way)\b[^.]{0,60}\b[A-Z]{2}\s\d{5}(-\d{4})?\b/i;
const EU_ADDRESS = /\b\d{4,5}\s+[A-ZÄÖÜ][a-zäöüß]+/;
const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;

/** Consumer law only applies to consumer sales. Use the questionnaire, else infer from the site. */
function consumerFacing(ctx: ScanContext) {
  if (ctx.q.audience) return ctx.q.audience !== "businesses";
  return !ctx.signals.b2b;
}

function rawAllText(ctx: ScanContext) {
  return ctx.pages.map((p) => p.text).join(" \n ");
}

export const consumerDetectors: Record<string, Detector> = {
  "consumer.identity_missing": (ctx, rule) => {
    if (!inJurisdiction(ctx, "UK") && !inJurisdiction(ctx, "EU")) return [];
    const raw = rawAllText(ctx);
    const hasEntity = ENTITY.test(raw);
    const hasAddress = UK_POSTCODE.test(raw) || US_ADDRESS.test(raw) || EU_ADDRESS.test(raw);
    const hasEmail = EMAIL.test(raw) || ctx.pages.some((p) => p.links.some((l) => l.href.startsWith("mailto:")));
    const missing: string[] = [];
    if (!hasEntity) missing.push("Legal business name (e.g. 'Example Ltd')");
    if (!hasAddress) missing.push("Geographic address");
    if (!hasEmail) missing.push("Email address");
    if (!missing.length) return [];
    const selling = ctx.signals.commerce || ctx.signals.accounts;
    // The UK/EU trader-information rules bite hardest on businesses selling there. For a company
    // with no sign of a UK or EU base we only crawled a few pages, so this is a prompt to check.
    const ukOrEu = ctx.signals.ukBusiness || ["UK", "EU"].includes(String(ctx.q.basedIn ?? "")) || /\.(uk|eu|ie|de|fr|nl|es|it|be|at|se|dk|fi|pt|pl)$/.test(ctx.hostname);
    if (!ukOrEu || ctx.signals.publicSector) {
      return [finding(rule, missing.map((m) => ({ detail: `Not found: ${m}` })), { severity: "low", confidence: 0.5, note: "We only read a handful of pages and didn't find these. They may be on pages we didn't reach." })];
    }
    // A contact form or chat can stand in for an email address (CJEU, Amazon EU, C-649/17).
    if (missing.length === 1 && !hasEmail) {
      return [finding(rule, [{ detail: "Not found: Email address" }], { severity: "low", confidence: 0.5, note: "A contact form or live chat that replies quickly can meet this requirement instead of an email address." })];
    }
    const severity = !selling ? "low" : missing.length >= 2 && ctx.signals.commerce ? "high" : "medium";
    return [finding(rule, missing.map((m) => ({ detail: `Not found: ${m}` })), { severity, confidence: ctx.signals.commerce ? 0.6 : 0.5 })];
  },

  "consumer.uk_company_details": (ctx, rule) => {
    if (!inJurisdiction(ctx, "UK")) return [];
    const raw = rawAllText(ctx);
    const ukCompany = !ctx.signals.publicSector && /\b(ltd|limited|llp|plc)\b/i.test(raw) && (ctx.signals.ukBusiness || ctx.q.basedIn === "UK");
    if (!ukCompany) return [];
    const html = ctx.pages.map((p) => p.html.replace(/<[^>]+>/g, " ")).join(" ");
    const number = /(company|registration|registered|crn|companies house|reg\.?)[\s\S]{0,80}?\b(SC|NI|OC)?\d{6,8}\b/i.test(raw) || /\b(SC|NI|OC)?\d{8}\b[\s\S]{0,60}(registered|company)/i.test(raw) || /(company|registered)[\s\S]{0,80}?\b(SC|NI|OC)?\d{8}\b/i.test(html);
    const office = /registered (office|address)/i.test(raw) || /registered (office|address)/i.test(html);
    const missing: string[] = [];
    if (!number) missing.push("Company number and place of registration");
    if (!office) missing.push("Registered office address");
    // We only see the pages we crawled; these details often live on one legal page.
    return missing.length ? [finding(rule, missing.map((m) => ({ detail: `Not found on the pages we scanned: ${m}` })), { confidence: 0.5 })] : [];
  },

  "consumer.vat_number": (ctx, rule) => {
    if (!inJurisdiction(ctx, "UK")) return [];
    const raw = rawAllText(ctx);
    if (!/\bVAT\b/.test(raw) || ctx.signals.publicSector) return [];
    if (/VAT\s*(reg(istration)?\.?\s*)?(no|number|#|id)?\.?:?\s*(GB)?\s?\d{3}\s?\d{4}\s?\d{2}/i.test(raw)) return [];
    if (/not (vat[- ])?registered( for vat)?|not registered for vat/i.test(raw)) return [];
    return [finding(rule, [{ detail: "VAT is mentioned but no VAT registration number was found." }], { confidence: 0.5 })];
  },

  "consumer.terms_missing": (ctx, rule) => {
    if (!(ctx.signals.commerce || ctx.signals.accounts || ctx.signals.subscriptions)) return [];
    if (ctx.policies.terms || hasLinkOrPage(ctx, "terms")) return [];
    // Combined or longer labels ("Privacy and terms", "Website terms of use", "Services agreement").
    const termsLabel = /\bterms\b|\bconditions of (use|sale)\b|\b(user|services?|customer|subscription) agreement\b/i;
    if (ctx.pages.some((p) => p.links.some((l) => l.text.length <= 60 && termsLabel.test(l.text)))) return [];
    // If "selling" was only inferred from page wording, be less certain.
    const strongCommerce = ctx.signals.accounts || ctx.vendors.some((v) => ["payments", "ecommerce", "bnpl"].includes(v.category)) || ctx.linkedKinds.has("checkout") || !!ctx.q.takesPayments;
    // A "Legal" hub page usually lists the terms; we may simply not have opened them.
    if (hasLinkOrPage(ctx, "legal")) {
      return [finding(rule, [{ url: ctx.linkedKinds.get("legal")?.url ?? ctx.home.finalUrl, detail: "No terms of service link found. Check your Legal page links to them." }], { confidence: 0.35, severity: "low" })];
    }
    return [finding(rule, [{ url: ctx.home.finalUrl, detail: "No terms of service link found." }], strongCommerce ? { confidence: 0.8 } : { confidence: 0.5, severity: "medium" })];
  },

  "consumer.unfair_terms": (ctx, rule) => {
    if ((!inJurisdiction(ctx, "UK") && !inJurisdiction(ctx, "EU")) || !consumerFacing(ctx)) return [];
    const pages = [ctx.policies.terms, ctx.policies.refund].filter(Boolean);
    const patterns: [RegExp, string][] = [
      [/no refunds?[^.]{0,30}(under any circumstances|whatsoever|will be (given|issued|made))|all sales are final|strictly no refunds|non-?refundable under any/i, "Blanket 'no refunds' wording conflicts with statutory rights"],
      [/(exclude|disclaim|not (be )?(liable|responsible))[^.]{0,80}(death|personal injury)[^.]{0,40}(negligence)?/i, "Appears to exclude liability for death or personal injury"],
      [/(reserve the right to|may|can) (change|modify|amend|update) (these|the|our) (terms|agreement)[^.]{0,40}(at any time )?without (prior )?notice/i, "Terms can be changed without notice"],
      [/(you (waive|give up)|waive (all|any|your)) (statutory|legal|consumer) rights/i, "Asks consumers to waive statutory rights"],
      [/(our|total) (maximum |aggregate )?liability[^.]{0,40}(shall not exceed|limited to) (£|\$|€)?\s?(0|1|5|10|zero|one)\b/i, "Liability cap set at a token amount"],
    ];
    const ev: Evidence[] = [];
    for (const doc of pages) {
      for (const [re, label] of patterns) {
        // "Nothing in these terms excludes liability for death…" is the lawful version, so skip negated matches.
        const g = new RegExp(re.source, "gi");
        for (const m of doc!.text.matchAll(g)) {
          const before = doc!.text.slice(Math.max(0, m.index - 160), m.index);
          if (/\b(nothing|not|never|neither|nor)\b[^.]*$|n't\s*$/i.test(before)) continue;
          ev.push({ url: doc!.url, snippet: snippetAround(doc!.text.slice(m.index), re, 40) ?? m[0], detail: label });
          break;
        }
      }
    }
    return ev.length ? [finding(rule, ev, { confidence: 0.7 })] : [];
  },

  "consumer.refund_missing": (ctx, rule) => {
    if (!ctx.signals.commerce) return [];
    if (ctx.policies.refund || hasLinkOrPage(ctx, "refund")) return [];
    if (/(refund|returns|cancellation) (policy|rights)/i.test(ctx.allText)) return [];
    // Refund and cancellation terms are often a section of the main terms.
    if (ctx.policies.terms && /\b(refunds?|refundable|cancell?(ation|ing) (your |the )?(subscription|membership|plan|order)|cancell?ing membership|cancellation and termination|right to cancel)\b/i.test(ctx.policies.terms.text)) return [];
    // "Selling" inferred only from wording (prices + "subscribe"), with no pricing, product or checkout page, is too weak to flag.
    const strongCommerce = !!ctx.q.takesPayments || !!ctx.q.physicalGoods || ctx.vendors.some((v) => ["payments", "ecommerce", "bnpl"].includes(v.category)) || (["checkout", "pricing", "product"] as const).some((k) => hasLinkOrPage(ctx, k));
    if (!strongCommerce) return [];
    if (!consumerFacing(ctx)) {
      return [finding(rule, [{ url: ctx.home.finalUrl, detail: "No refund or cancellation policy found. This looks like a business-to-business product, where it's good practice rather than a legal requirement." }], { severity: "low", confidence: 0.45 })];
    }
    // No basket, checkout or payment provider on this site: purchases (memberships, app subscriptions)
    // probably happen elsewhere, where the refund terms may be.
    const onSiteCheckout = !!ctx.q.takesPayments || !!ctx.q.physicalGoods || ctx.vendors.some((v) => ["payments", "ecommerce", "bnpl"].includes(v.category)) || hasLinkOrPage(ctx, "checkout");
    if (!onSiteCheckout) {
      return [
        finding(rule, [{ url: ctx.home.finalUrl, detail: "Products or prices are shown, but we found no basket, checkout or payment provider on this site and no refund policy." }], {
          severity: "low",
          confidence: 0.45,
          note: "If purchases happen on another site or app store, check the refund terms there.",
        }),
      ];
    }
    return [finding(rule, [{ url: ctx.home.finalUrl, detail: "Site appears to sell, but no refund/returns policy was found." }], { confidence: 0.75 })];
  },

  "consumer.no_14_day_right": (ctx, rule) => {
    const doc = ctx.policies.refund;
    if (!doc || !consumerFacing(ctx) || (!inJurisdiction(ctx, "UK") && !inJurisdiction(ctx, "EU"))) return [];
    // Only judge pages that are really about refunds or returns.
    if (!/\b(refund|return|cancel)/i.test(doc.text)) return [];
    // A longer returns window, or an explicit mention of the cancellation right, is fine.
    if (/\b(14|fourteen|[2-9]\d|1\d\d)[- ](calendar |working |business )?days?\b|right to cancel|cancellation (right|period)|consumer contracts regulations|cooling[- ]off/i.test(doc.text)) return [];
    return [finding(rule, [{ url: doc.url, detail: "Refund wording doesn't mention the 14-day cancellation right or a longer returns period." }], { severity: "medium", confidence: 0.55 })];
  },

  "consumer.fake_urgency": (ctx, rule) => {
    const ev: Evidence[] = [];
    const re = /((offer|sale|deal|discount|price|launch) (ends|expires) in|ends tonight|hurry[,!]|limited time only|last chance|expires in \d|only today|price goes up in)/i;
    for (const p of ctx.pages) {
      if (p.kinds.some((k) => ["privacy", "terms", "cookies", "legal", "refund"].includes(k))) continue;
      // Wording is required: a "countdown" class on its own is often a harmless component name.
      const s = snippetAround(p.text, re, 50);
      if (!s) continue;
      const timer = /class="[^"]*(countdown|count-down)[^"]*"|deadlinefunnel|data-countdown|evergreen.?timer/i.test(p.html);
      ev.push({ url: p.finalUrl, snippet: s, detail: timer ? "Urgency wording next to a countdown timer" : undefined });
    }
    return ev.length ? [finding(rule, ev.slice(0, 4), { confidence: 0.5 })] : [];
  },

  "consumer.unverified_reviews": (ctx, rule) => {
    const platform = ctx.vendors.some((v) => v.category === "reviews");
    const ev: Evidence[] = [];
    for (const p of ctx.pages) {
      if (p.kinds.some((k) => ["privacy", "terms", "cookies", "legal", "community", "refund"].includes(k))) continue;
      const markup = /class="[^"]*testimonial|id="testimonials?"|itemprop="review"|class="[^"]*review-card/i.test(p.html);
      const words = snippetAround(p.text, /(what (our )?(customers|clients|users|founders) (say|are saying)|loved by|★★★★★|5\/5 stars|rated 5 stars)/i, 60);
      if (markup || words) ev.push({ url: p.finalUrl, snippet: words, detail: markup ? "Testimonial markup found" : undefined });
    }
    if (!ev.length) return [];
    if (platform) return [];
    if (/(verified (purchase|buyer|customer|review)|via (trustpilot|google|g2|capterra|yelp|tripadvisor)|review policy|how we (collect|moderate|verify) reviews|reviews are (verified|independent)|verify your review)/i.test(ctx.allText)) return [];
    return [finding(rule, ev.slice(0, 3), { confidence: 0.45, note: "We can't tell whether testimonials are genuine. Check each has a verifiable source." })];
  },

  "consumer.subscription_terms": (ctx, rule) => {
    if (!ctx.signals.subscriptions || !consumerFacing(ctx)) return [];
    const text = [ctx.marketingText, ctx.policies.terms?.textLower ?? "", pageOfKind(ctx, "pricing")?.textLower ?? ""].join(" ");
    const renewal = /(auto(matically)?[- ]?renew|renews (automatically|monthly|annually|yearly|each|every)|until (you )?cancel|recurring (charge|payment|billing)|billed (monthly|annually|yearly) until)/i.test(text);
    const cancel = /(cancel (any ?time|at any time|online|in (your )?(account|settings|dashboard|billing))|one[- ]click cancel|cancel in (two|2|one|1) clicks?)/i.test(text);
    const missing: string[] = [];
    if (!renewal) missing.push("Automatic renewal isn't stated");
    if (!cancel) missing.push("No clear 'cancel anytime / cancel online' wording");
    if (!missing.length) return [];
    const pricing = pageOfKind(ctx, "pricing");
    // Without a pricing page the renewal terms are probably on a product or sign-up page we didn't read.
    if (!pricing) return [finding(rule, missing.map((m) => ({ detail: m })), { severity: "medium", confidence: 0.45, note: "We didn't find a pricing page, so the renewal and cancellation terms may be on a product or sign-up page we didn't read." })];
    return [finding(rule, missing.map((m) => ({ detail: m, url: pricing.finalUrl })), { severity: missing.length === 2 ? "high" : "medium", confidence: 0.55 })];
  },

  "consumer.trial_terms": (ctx, rule) => {
    if (!/free trial|try (it )?free for \d+/i.test(ctx.marketingText)) return [];
    if (/(after (your|the) (free )?trial|trial ends|then (£|\$|€)\s?\d|will be charged|remind(er)? (you )?before|we('ll| will) (email|remind|notify) you|no (credit )?card required)/i.test(ctx.allText)) return [];
    return [finding(rule, [{ url: pageOfKind(ctx, "pricing")?.finalUrl ?? ctx.home.finalUrl, snippet: snippetAround(ctx.marketingText, /free trial/i, 60) }], { confidence: 0.6 })];
  },

  "consumer.preticked_addons": (ctx, rule) => {
    const re = /(insurance|protection|warranty|donat|add[- ]?on|extra|upgrade|priority|gift ?wrap|carbon offset|tip\b|express)/i;
    const ev: Evidence[] = [];
    for (const p of ctx.pages) {
      for (const f of p.forms) {
        for (const fl of f.fields) {
          if (fl.type === "checkbox" && fl.checked && re.test(`${fl.label} ${fl.name} ${fl.id}`) && !/newsletter|marketing|remember/i.test(fl.label + fl.name)) {
            ev.push({ url: p.finalUrl, detail: `Pre-ticked: ${fl.label || fl.name}` });
          }
        }
      }
    }
    return ev.length ? [finding(rule, ev, { confidence: 0.8 })] : [];
  },

  "consumer.delivery_info": (ctx, rule) => {
    if (!ctx.signals.physicalGoods) return [];
    if (hasLinkOrPage(ctx, "shipping")) return [];
    if (/(delivery|shipping) (times?|costs?|charges?|rates?|policy|information|info|is free|within|takes)|free (delivery|shipping)|ships? (within|in) \d/i.test(ctx.allText)) return [];
    // Non-English shops: Versand / Lieferung, livraison, envío, verzending, spedizione.
    if (/\b(versand(kosten|info|bedingungen|zeit|zeiten)?|lieferzeit(en)?|lieferung|kostenlose(r)? (versand|lieferung)|livraison|frais de port|env[íi]o|gastos de env[íi]o|verzend(ing|kosten)|bezorging|spedizione)\b/i.test(ctx.allText)) return [];
    return [finding(rule, [{ url: ctx.home.finalUrl, detail: "Sells physical goods, but no delivery information found." }], { confidence: 0.65 })];
  },

  "consumer.gift_card_expiry": (ctx, rule) => {
    if (!/\b(gift ?cards?|e-?gift|gift vouchers?|gift certificates?)\b/i.test(ctx.marketingText)) return [];
    if (/(expir|valid (for|until)|no expiry|never expire|does not expire)/i.test(ctx.allText)) return [];
    return [finding(rule, [{ snippet: snippetAround(ctx.marketingText, /gift ?cards?|vouchers?/i, 60) }], { confidence: 0.55 })];
  },
};

// ---------------------------------------------------------------------------
// Marketing
// ---------------------------------------------------------------------------

const AFFILIATE = /(amzn\.to\/|amazon\.[a-z.]+\/[^"'\s]*[?&]tag=|[?&](aff|affiliate|aff_id|affid)=[^&"'\s]+|shareasale\.com\/r\.cfm|awin1\.com\/cread|go\.skimresources\.com|hop\.clickbank\.net|click\.linksynergy\.com|anrdoezrs\.net|jdoqocy\.com|tkqlhce\.com|dpbolvw\.net|kqzyfj\.com|prf\.hn\/click|impact\.com\/|\.sjv\.io\/|pxf\.io\/|bit\.ly\/[^"'\s]*aff|partnerstack\.com|rstyle\.me|shopstyle\.it|lt\.ltk\.com)/i;

export const marketingDetectors: Record<string, Detector> = {
  "marketing.newsletter_consent": (ctx, rule) => {
    if (!inJurisdiction(ctx, "UK") && !inJurisdiction(ctx, "EU")) return [];
    const ev: Evidence[] = [];
    for (const p of ctx.pages) {
      for (const f of p.forms) {
        if (!/newsletter|subscribe|mailing list|updates|offers|promotions|marketing/i.test(f.text)) continue;
        if (!f.fields.some((fl) => fl.type === "email" || /email/.test(fl.name))) continue;
        // Judge the visible label: a pre-ticked list choice ("Mozilla Foundation") in a newsletter form isn't a consent box.
        const pre = f.fields.find((fl) => fl.type === "checkbox" && fl.checked && /newsletter|marketing|offers|updates|news\b|e-?mails?\b|promotions/i.test(fl.label));
        if (pre) ev.push({ url: p.finalUrl, detail: `Marketing consent box pre-ticked: ${pre.label || pre.name}` });
        else if (!/(unsubscribe|opt[- ]out|privacy|consent|you can (unsubscribe|opt out))/i.test(f.text) && !/href="[^"]*privacy/i.test(f.html)) ev.push({ url: p.finalUrl, detail: "Signup doesn't say what people will receive or how to unsubscribe" });
      }
    }
    if (!ev.length) return [];
    const preTicked = ev.some((e) => e.detail?.startsWith("Marketing consent box pre-ticked"));
    return [finding(rule, ev, { severity: preTicked ? "medium" : "low", confidence: 0.65 })];
  },

  "marketing.sms_consent": (ctx, rule) => {
    const ev: Evidence[] = [];
    for (const p of ctx.pages) {
      for (const f of p.forms) {
        const tel = f.fields.some((fl) => fl.type === "tel" || /phone|mobile|whatsapp/.test(`${fl.name} ${fl.id}`));
        if (!tel || !/(\bsms\b|text (message|alert|update)s?|whatsapp|\btexts\b)/i.test(f.text)) continue;
        if (/(msg (&|and) data rates|reply stop|text stop|consent is not a condition|recurring (automated )?(marketing )?(text|messages))/i.test(f.text)) continue;
        ev.push({ url: p.finalUrl, detail: "Phone signup for texts without TCPA-style consent wording" });
      }
    }
    return ev.length ? [finding(rule, ev, { confidence: 0.7 })] : [];
  },

  "marketing.affiliate_undisclosed": (ctx, rule) => {
    const ev: Evidence[] = [];
    for (const p of ctx.pages) {
      const aff = p.links.filter((l) => AFFILIATE.test(l.href) && !l.href.includes(ctx.hostname));
      if (!aff.length) continue;
      if (/(affiliate|commission|we (may )?earn|earn from qualifying purchases|#ad\b|\bsponsored\b|paid (link|partnership)|advertising disclosure)/i.test(p.text)) continue;
      ev.push({ url: p.finalUrl, detail: `${aff.length} affiliate link(s), e.g. ${aff[0].href.slice(0, 90)}` });
    }
    return ev.length ? [finding(rule, ev, { confidence: 0.8 })] : [];
  },

  "marketing.greenwashing": (ctx, rule) => {
    // Product-level claims only. Generic words like "sustainable for you" or a partner's
    // name ("Oxford Net Zero") aren't environmental claims about a product.
    const re = /\b(eco[- ]friendly|environmentally friendly|(100%|fully|completely) sustainable|sustainably (sourced|made|produced)|carbon[- ]neutral|climate[- ](positive|neutral)|planet[- ]friendly|biodegradable|zero[- ]waste|plastic[- ]free|100% recyclable|green(er)? (choice|product|alternative)|(we are|we're|is|are) net[- ]zero)\b/i;
    const ev: Evidence[] = [];
    const claims = new Set<string>();
    for (const p of ctx.pages) {
      if (p.kinds.some((k) => ["privacy", "terms", "cookies", "legal", "careers", "about"].includes(k))) continue;
      const m = p.text.match(new RegExp(re.source, "gi")) ?? [];
      for (const c of m) claims.add(c.toLowerCase());
      const s = snippetAround(p.text, re, 60);
      if (s) ev.push({ url: p.finalUrl, snippet: s });
    }
    if (!ev.length) return [];
    if (/(certified|certification|b corp|fsc|verified by|methodology|independently (verified|audited)|life[- ]cycle|third[- ]party (verified|audited)|iso 14001)/i.test(ctx.allText)) return [];
    return [finding(rule, ev.slice(0, 3), claims.size >= 2 ? { confidence: 0.6 } : { confidence: 0.45, severity: "low" })];
  },
};

// ---------------------------------------------------------------------------
// Children, UGC
// ---------------------------------------------------------------------------

const CHILD = /(for kids|for children|kids'? (games|activities|learning|zone)|ages? \d{1,2}\s?(-|to|–)\s?1[0-7]\b|\b(5|6|7|8|9|10|11|12)[- ]year[- ]olds?|primary school|homework help|key stage [12]|ks[12]\b|children'?s (games|stories|learning|books)|for little ones|parents and kids)/gi;
const AGE_CHECK = /(age (verification|check|assurance|gate)|parental (consent|permission|controls)|children'?s (privacy|code)|under (the age of )?1[3-8]|coppa|verify your age)/i;

export const childrenDetectors: Record<string, Detector> = {
  "children.child_directed": (ctx, rule) => {
    const matches = ctx.marketingText.match(CHILD) ?? [];
    const distinct = new Set(matches.map((m) => m.toLowerCase()));
    if (distinct.size < 2 && !ctx.q.servesUnder18) return [];
    if (AGE_CHECK.test(ctx.allText)) return [];
    const ev: Evidence[] = [...distinct].slice(0, 4).map((m) => ({ snippet: m }));
    if (ctx.q.servesUnder18) ev.push({ detail: "Questionnaire: serves under-18s" });
    return [finding(rule, ev, { confidence: 0.6 })];
  },

  "children.no_parental_consent": (ctx, rule) => {
    // Shops selling children's products to parents aren't child-directed. Only flag when
    // the questionnaire says so, or the site is clearly aimed at children and doesn't sell.
    const strongChild = (new Set((ctx.marketingText.match(CHILD) ?? []).map((m) => m.toLowerCase())).size >= 4 && !ctx.signals.commerce);
    if (!ctx.q.servesUnder18 && !strongChild) return [];
    const collects = ctx.pages.some((p) => p.forms.some((f) => f.fields.some((fl) => !fl.hidden && (fl.type === "email" || /name|email|age|birth/.test(fl.name)))));
    if (!collects) return [];
    if (/(parent(al)? (consent|permission|email)|guardian|verifiable parental)/i.test(ctx.allText)) return [];
    return [finding(rule, [{ detail: "Child-directed signals plus forms that collect personal data, with no parental consent wording." }], { confidence: 0.6 })];
  },

  "children.age_restricted": (ctx, rule) => {
    const re = /\b(vapes?|vaping|e-?liquids?|e-?cigs?|nicotine pouch(es)?|alcohol|wines?|beers?|spirits|whisk(e)?y|vodka|\bgin\b|rum|knife|knives|blades?|cbd|thc|delta-?8|kratom|casino|betting|sportsbook|poker|adult content|xxx|porn|escorts?|airsoft|crossbows?)\b/gi;
    const adult = /\b(adult content|xxx|porn|escorts?|casino|betting|sportsbook)\b/i.test(ctx.marketingText);
    const hits = ctx.marketingText.match(re) ?? [];
    if (!(adult || (ctx.signals.commerce && hits.length >= 3))) return [];
    if (/(over 18|18\+|21\+|age verification|verify your age|are you (over )?(18|21)|date of birth|challenge 2[15]|think 2[15]|age check|must be 18)/i.test(ctx.allText)) return [];
    const kinds = [...new Set(hits.map((h) => h.toLowerCase()))].slice(0, 5);
    return [finding(rule, [{ detail: `Mentions: ${kinds.join(", ")}` }], { confidence: 0.6 })];
  },

  "children.osa_ugc": (ctx, rule) => {
    if (!ctx.signals.ugc || !inJurisdiction(ctx, "UK")) return [];
    if (/(report (this|abuse|content|a post|comment|user)|flag (this|content|post)|content (policy|guidelines)|community (guidelines|rules|standards)|moderation|acceptable use policy|notice and takedown|trust (&|and) safety)/i.test(ctx.allText)) return [];
    // An acceptable-use policy or a copyright takedown process shows content can be reported.
    if (hasLinkOrPage(ctx, "community") || hasLinkOrPage(ctx, "dmca")) return [];
    if (ctx.signals.ugcElsewhere) return [finding(rule, [{ detail: "The site links to a community forum we didn't scan; we found no reporting or moderation wording on the pages we read." }], { confidence: 0.45, severity: "medium", note: FORUM_NOTE })];
    return [finding(rule, [{ detail: "User posting/upload features found with no reporting or moderation wording." }], { confidence: 0.6 })];
  },
};

const FORUM_NOTE = "The forum is on a separate part of the site we didn't scan, and its guidelines or reporting tools may be there.";

export const ugcDetectors: Record<string, Detector> = {
  "ugc.no_content_policy": (ctx, rule) => {
    if (!ctx.signals.ugc) return [];
    if (hasLinkOrPage(ctx, "community") || /(community guidelines|content policy|acceptable use|community standards|house rules)/i.test(ctx.allText)) return [];
    if (ctx.signals.ugcElsewhere) return [finding(rule, [{ detail: "No community guidelines found on the pages we read." }], { confidence: 0.45, severity: "low", note: FORUM_NOTE })];
    return [finding(rule, [{ detail: "No community guidelines or content policy found." }], { confidence: 0.65 })];
  },
  "ugc.no_dmca": (ctx, rule) => {
    if (!ctx.signals.ugc || !inJurisdiction(ctx, "US")) return [];
    if (hasLinkOrPage(ctx, "dmca") || /(dmca|copyright (infringement|complaint|policy|agent)|notice and takedown)/i.test(ctx.allText)) return [];
    if (ctx.signals.ugcElsewhere) return [finding(rule, [{ detail: "No copyright complaint process found on the pages we read." }], { confidence: 0.45, severity: "low", note: FORUM_NOTE })];
    return [finding(rule, [{ detail: "No copyright complaint process found." }], { confidence: 0.6 })];
  },
};

// ---------------------------------------------------------------------------
// Payments, health, IP, platforms, employment
// ---------------------------------------------------------------------------

export const paymentDetectors: Record<string, Detector> = {
  "payments.raw_card_fields": (ctx, rule) => {
    const ev: Evidence[] = [];
    for (const p of ctx.pages) {
      for (const f of p.forms) {
        const card = f.fields.find((fl) => !fl.hidden && (/cc-number|cc-csc/.test(fl.autocomplete) || /card.?(number|no)|cardnumber|cc-?num|ccnum|\bcvv\b|\bcvc\b|security code/.test(`${fl.name} ${fl.id} ${fl.label.toLowerCase()} ${fl.placeholder}`)));
        if (card) ev.push({ url: p.finalUrl, detail: `Field "${card.label || card.name || card.id}" collects card data directly on the page` });
      }
    }
    return ev.length ? [finding(rule, ev, { confidence: 0.8 })] : [];
  },

  "payments.restricted_business": (ctx, rule) => {
    if (!ctx.vendors.some((v) => ["stripe", "paypal", "square", "braintree"].includes(v.id))) return [];
    const re = /\b(cbd|thc|kratom|firearms?|ammunition|gun parts|adult content|escorts?|casino|sports betting|online pharmacy|prescription (drugs|medication)|steroids|nicotine|e-?cigarettes?|vapes?|fake ids?|replicas?|counterfeit|crypto(currency)? exchange|forex|binary options|multi-?level marketing|\bmlm\b|debt (collection|relief)|psychic|tarot reading)\b/gi;
    const hits = [...new Set((ctx.marketingText.match(re) ?? []).map((h) => h.toLowerCase()))];
    if (!hits.length) return [];
    return [finding(rule, [{ detail: `Mentions: ${hits.slice(0, 5).join(", ")}` }], { confidence: 0.5 })];
  },

  "payments.finprom": (ctx, rule) => {
    // Promotional wording only. Merely accepting crypto as a payment method, or mentioning
    // "stablecoins" in a product list, isn't a financial promotion.
    const re = /\b((buy|invest in|trade|earn) (bitcoin|crypto(currency)?|ethereum|stocks|shares)|invest(ing)? (with|in) us|day trading|trading (signals|bot|course)|copy trading|forex (trading|signals)|investment (returns|opportunity)|passive income|financial freedom|get rich|make (£|\$)?\d+k? (a|per) (day|week|month)|guaranteed (returns|profits?)|roi of \d+%|earn (up to )?\d+(\.\d+)?% (apy|apr|interest|returns))\b/gi;
    const hits = new Set((ctx.marketingText.match(re) ?? []).map((h) => h.toLowerCase()));
    if (hits.size < 2 && !(ctx.q.financialData && hits.size >= 1)) return [];
    if (/(capital (is )?at risk|you (could|may|might) lose (all|some|the)|don'?t invest unless|not financial advice|past performance (is not|isn'?t)|high[- ]risk investment)/i.test(ctx.allText)) return [];
    return [finding(rule, [{ snippet: snippetAround(ctx.marketingText, new RegExp(re.source, "i"), 60) }], { confidence: 0.65 })];
  },

  "payments.bnpl": (ctx, rule) => {
    const vendor = ctx.vendors.find((v) => v.category === "bnpl");
    const text = /(pay in (3|4|three|four)|buy now,? pay later|klarna|clearpay|afterpay)/i.test(ctx.marketingText);
    if (!vendor && !text) return [];
    if (/(credit (is )?subject to status|18\+|late fees? (may|might|can) apply|t&cs apply|terms apply|borrowing more than you can afford)/i.test(ctx.allText)) return [];
    return [finding(rule, [{ detail: vendor ? `${vendor.name} detected` : "BNPL messaging found" }], { confidence: 0.55 })];
  },

  "payments.prize_draw": (ctx, rule) => {
    const draw = /(prize draw|raffle|competition|giveaway|sweepstakes?)/i.test(ctx.marketingText);
    const paid = /(tickets? (cost|for|from|are) (£|\$)|(£|\$)\s?\d+(\.\d\d)? (per|a) (ticket|entry)|buy (more )?tickets|entries from (£|\$))/i.test(ctx.marketingText);
    if (!draw || !paid) return [];
    if (/(free (entry|postal entry|route)|postal entry|no purchase necessary|enter for free|free method of entry)/i.test(ctx.allText)) return [];
    return [finding(rule, [{ snippet: snippetAround(ctx.marketingText, /(prize draw|raffle|competition|giveaway)/i, 80) }], { confidence: 0.7 })];
  },
};

export const healthDetectors: Record<string, Detector> = {
  "health.medical_claims": (ctx, rule) => {
    const re = /\b((cures?|treats?|heals?|prevents?|reverses?)\s(?:your\s)?(cancer|diabetes|arthritis|anxiety|depression|covid|insomnia|acne|eczema|psoriasis|disease|infections?|alzheimer'?s|adhd|high blood pressure|hypertension|obesity)|detox(ify|ifies|ing)?\b|boosts? (your )?immun(e|ity)( system)?|clinically proven to (cure|treat|prevent)|anti-?(cancer|viral))/gi;
    // News sites report on health; that's journalism, not a claim about something they sell.
    if (ctx.signals.publisher && !ctx.signals.commerce) return [];
    const productContext = ctx.signals.commerce || /(supplement|capsules?|gummies|tincture|serum|cream|tea|oil|powder|tablets?)/i.test(ctx.marketingText);
    if (!productContext) return [];
    const ev: Evidence[] = [];
    for (const p of ctx.pages) {
      if (p.kinds.some((k) => ["privacy", "terms", "cookies"].includes(k))) continue;
      const s = snippetAround(p.text, new RegExp(re.source, "i"), 60);
      if (s) ev.push({ url: p.finalUrl, snippet: s });
    }
    return ev.length ? [finding(rule, ev.slice(0, 4), { confidence: 0.65 })] : [];
  },

  "health.health_data_consent": (ctx, rule) => {
    // Long labels are usually consent text ("…the latest health tips…"), not a health question.
    const fields = ctx.pages.some((p) => p.forms.some((f) => f.fields.some((fl) => !fl.hidden && fl.type !== "checkbox" && /health|medical|condition|symptom|medication|diagnos/.test(`${fl.name} ${fl.label.length <= 40 ? fl.label.toLowerCase() : ""}`))));
    if (!fields && !ctx.q.healthData) return [];
    if (/(explicit consent|i consent to [^.]{0,60}health|consumer health data (privacy )?policy)/i.test(ctx.allText)) return [];
    return [finding(rule, [{ detail: fields ? "Forms ask for health information" : "Questionnaire: handles health data" }], { confidence: 0.6 })];
  },

  "health.no_medical_disclaimer": (ctx, rule) => {
    const advice = /(symptom checker|ask (a|our) (doctor|therapist|nurse|ai)|telehealth|telemedicine|online consultation|therapy sessions?|health advice|medical advice|diagnos(e|is) (your|you))/i.test(ctx.marketingText);
    if (!advice && !ctx.q.healthData) return [];
    // A business tool that lists "Telehealth" as a customer use case (scheduling, CRM…) gives no advice itself.
    if (ctx.signals.b2b && !ctx.q.healthData) return [];
    if (/(not (a substitute for|intended as|intended to (be|replace))[^.]{0,30}(medical|professional) advice|not medical advice|seek (professional|medical) (advice|help)|in an emergency|call 999|call 911|call (or text )?988|samaritans|if you(['’]re| are) in (a |an urgent )?crisis|crisis (line|helpline|text line|resources|support)|(may|might) be in danger|immediate help)/i.test(ctx.allText)) return [];
    // Only a real advice tool (or the owner's own answer) is high risk; health articles on a shop are not.
    const tool = /(symptom checker|ask (a|our) (doctor|therapist|nurse|ai)|telehealth|telemedicine|online consultation|therapy sessions?|diagnos(e|is) (your|you))/i.test(ctx.marketingText);
    return [
      finding(rule, [{ url: ctx.home.finalUrl, detail: "Health or advice features with no 'not medical advice' or emergency wording found on the pages we scanned." }], tool || ctx.q.healthData ? { confidence: 0.6 } : { confidence: 0.45, severity: "medium" }),
    ];
  },
};

const BRANDS = ["google", "apple", "amazon", "paypal", "microsoft", "netflix", "facebook", "instagram", "whatsapp", "tiktok", "chatgpt", "openai", "stripe", "shopify", "youtube", "spotify", "nike", "adidas", "disney", "tesla", "mastercard", "coinbase", "binance", "airbnb", "linkedin", "playstation", "xbox", "nintendo", "rolex", "gucci", "claude", "anthropic", "gemini"];

export const ipDetectors: Record<string, Detector> = {
  "ip.stock_images": (ctx, rule) => {
    const re = /(shutterstock\.com|istockphoto\.com|gettyimages\.|stock\.adobe\.com|t\d\.ftcdn\.net|as\d\.ftcdn\.net|dreamstime\.com|123rf\.com|depositphotos\.com|alamy\.com)/i;
    const ev: Evidence[] = [];
    for (const p of ctx.pages) for (const i of p.images) if (re.test(i.src)) ev.push({ url: p.finalUrl, detail: i.src.slice(0, 140) });
    for (const a of ctx.assets.filter((x) => x.kind === "css")) {
      const m = a.content.match(new RegExp(`url\\(["']?([^"')]*${re.source}[^"')]*)`, "i"));
      if (m) ev.push({ url: a.url, detail: m[1].slice(0, 140) });
    }
    return ev.length ? [finding(rule, ev.slice(0, 5), { confidence: 0.7 })] : [];
  },

  "ip.font_licence": (ctx, rule) => {
    const re = /font-family\s*:\s*["']?(helvetica neue|proxima nova|gotham|avenir( next)?|futura pt|circular( std)?|graphik|gt walsheim|brandon grotesque|museo sans|din pro|sofia pro|aktiv grotesk|neue haas)/i;
    const ev: Evidence[] = [];
    const css = [...ctx.assets.filter((a) => a.kind === "css").map((a) => ({ url: a.url, content: a.content })), ...ctx.pages.map((p) => ({ url: p.finalUrl, content: p.inlineStyles }))];
    for (const c of css) {
      const faces = c.content.match(/@font-face\s*\{[^}]+\}/gi) ?? [];
      for (const face of faces) {
        const m = face.match(re);
        const src = face.match(/url\(["']?([^"')]+)/i)?.[1] ?? "";
        const selfHosted = src && !/typekit|fonts\.(googleapis|gstatic)|fonts\.com|myfonts|monotype/i.test(src);
        if (m && selfHosted) ev.push({ url: c.url, detail: `Self-hosted "${m[1]}"` });
      }
    }
    const uniq = ev.filter((e, i) => ev.findIndex((x) => x.detail === e.detail) === i);
    return uniq.length ? [finding(rule, uniq.slice(0, 4), { confidence: 0.5 })] : [];
  },

  "ip.trademark_domain": (ctx, rule) => {
    if (ctx.isLocal) return [];
    const reg = registrableDomain(ctx.hostname);
    const label = reg.split(".")[0];
    const tokens = label.split(/[-_\d]+/).filter(Boolean);
    const hit = BRANDS.find((b) => label !== b && (tokens.includes(b) || (label.startsWith(b) && label.length > b.length + 2) || (label.endsWith(b) && label.length > b.length + 2)));
    if (!hit) return [];
    return [finding(rule, [{ detail: `Domain "${reg}" contains "${hit}"` }], { confidence: 0.5 })];
  },
};

export const platformDetectors: Record<string, Detector> = {
  "platform.app_store": (ctx, rule) => {
    const apps = ctx.signals.appLinks;
    if (!apps.length) return [];
    const missing: string[] = [];
    if (!ctx.policies.privacy) missing.push("Privacy policy URL");
    const deletion = hasLinkOrPage(ctx, "deletion") || /(delete (your|my) account|account deletion)/i.test(ctx.allText);
    if (!deletion) missing.push("Account deletion page");
    if (!missing.length) return [];
    const ev = [...missing.map((m) => ({ detail: `Not found: ${m}` })), { detail: `App links: ${apps.slice(0, 2).join(", ")}` }];
    // Links to several different apps (a store or "apps we like" page) don't show the site has an app of its own.
    const iosIds = new Set(apps.map((a) => a.match(/apps\.apple\.com\/.*?\/id(\d+)/)?.[1]).filter(Boolean));
    const playIds = new Set(apps.map((a) => a.match(/play\.google\.com\/.*?[?&]id=([\w.]+)/)?.[1]).filter(Boolean));
    if (iosIds.size > 1 || playIds.size > 1) {
      return [finding(rule, ev, { severity: "low", confidence: 0.35, note: "The site links to several different apps, so they may not be its own. This only applies to apps you publish." })];
    }
    const explained = !!ctx.policies.privacy && /(right to (erasure|delete|deletion|be forgotten)|erasure|request (that we )?delet|ask us to delete|close your account)/i.test(ctx.allText);
    if (missing.length === 1 && explained) {
      return [finding(rule, ev, { severity: "medium", confidence: 0.45, note: "The privacy policy explains how to ask for data to be deleted. App stores want a web page where people can start deleting their account, which may exist on a page we didn't read." })];
    }
    return [finding(rule, ev, { confidence: 0.75 })];
  },
};

export const employmentDetectors: Record<string, Detector> = {
  "employment.no_salary": (ctx, rule) => {
    const careers = ctx.pages.filter((p) => p.kinds.includes("careers"));
    const withJobs = careers.filter((p) => /(apply now|job description|responsibilities|requirements|we'?re looking for|about the role)/i.test(p.text));
    if (!withJobs.length) return [];
    const salary = withJobs.some((p) => /(£|\$|€)\s?\d{2,3}(,\d{3}|k)|salary:?\s*(£|\$|€)|pay range|compensation:/i.test(p.text));
    if (salary) return [];
    return [finding(rule, withJobs.map((p) => ({ url: p.finalUrl, detail: "Job listing without a pay range" })), { confidence: 0.4, note: "This applies if you hire in US states with pay-transparency laws or in the EU. UK law doesn't require pay ranges." })];
  },

  "employment.modern_slavery": (ctx, rule) => {
    if (!ctx.q.largeBusiness) return [];
    if (hasLinkOrPage(ctx, "modern_slavery") || /modern slavery/i.test(ctx.allText)) return [];
    return [finding(rule, [{ detail: "Questionnaire: UK turnover £36m+, but no modern slavery statement linked." }], { confidence: 0.8 })];
  },
};
