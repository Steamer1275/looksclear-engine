import type { ConsentStateResult } from "../types";
import { TRACKING_COOKIE, VENDORS_BY_ID, vendorForUrl } from "../vendors";
import type { BrowserHomeResult, RawConsentState } from "./browser";

/** Cookieless pings sent with consent denied: Google Consent Mode (gcs=G100) and Microsoft UET (asc=D). */
const DENIED_PING = /[?&](?:gcs=G100|asc=D)(?:&|$)/;
/** GA4 session handshake (/g/s/collect) with no client ID or measurement ID: carries no visitor identifier. */
const ANONYMOUS_HANDSHAKE = /google-analytics\.com\/g\/s\/collect\?/;

function cookielessPing(u: string): boolean {
  if (DENIED_PING.test(u)) return true;
  return ANONYMOUS_HANDSHAKE.test(u) && !/[?&](?:cid|tid|uid)=/.test(u);
}

function trackersIn(urls: string[]): ConsentStateResult["trackers"] {
  const seen = new Map<string, ConsentStateResult["trackers"][number]>();
  for (const u of urls) {
    if (cookielessPing(u)) continue;
    const v = vendorForUrl(u);
    const def = v && VENDORS_BY_ID[v.id];
    if (!def || !def.needsConsent || def.essential || def.category === "consent" || def.category === "tag_manager") continue;
    if (!seen.has(def.id)) seen.set(def.id, { vendorId: def.id, name: def.name, url: u.slice(0, 200) });
  }
  return [...seen.values()];
}

/** Turns raw browser runs into per-state tracker and cookie results, first visit included. */
export function analyseConsentJourney(first: Pick<BrowserHomeResult, "requests" | "cookies"> | null, raw: RawConsentState[]): ConsentStateResult[] {
  const out: ConsentStateResult[] = [];
  if (first) {
    out.push({
      state: "first_visit",
      ok: true,
      trackers: trackersIn(first.requests.filter((r) => r.type !== "media").map((r) => r.url)),
      cookies: first.cookies.filter((c) => TRACKING_COOKIE.test(c.name)).map((c) => c.name),
    });
  }
  for (const r of raw) {
    out.push({
      state: r.state,
      ok: r.ok,
      clicked: r.clicked,
      trackers: r.ok ? trackersIn(r.requests) : [],
      cookies: r.ok ? [...new Set(r.newCookies.filter((c) => TRACKING_COOKIE.test(c.name)).map((c) => c.name))] : [],
      bannerShown: r.bannerShown,
      note: r.note,
    });
  }
  return out;
}
