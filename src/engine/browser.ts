import dns from "node:dns/promises";
import net from "node:net";
import type { Browser, BrowserContext, Frame, Page } from "playwright";
import type { ConsentStateId } from "../types";
import { startGuardedProxy, type GuardedProxy, type GuardedProxyOptions } from "./browser-proxy";
import { isPrivateAddress, USER_AGENT } from "./net";

/**
 * Headless browser checks. The main load has NO interaction: we open the page, wait, and
 * record what fires before a visitor has made any consent choice.
 *
 * The consent journey then repeats the load in fresh, isolated browser profiles and clicks
 * only the cookie banner's own buttons (accept all, reject all, or customise and untick every
 * optional category), then reloads, to see what still fires. We never type, submit forms,
 * sign in or click anything outside the cookie banner.
 */

export interface BrowserCookie {
  name: string;
  /** Kept in memory for analysis (e.g. weak JWT checks) only; never stored or reported. */
  value?: string;
  domain: string;
  firstParty: boolean;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: string;
}

export interface ConsentBannerInfo {
  found: boolean;
  text: string;
  buttons: { text: string; area: number; prominent: boolean }[];
  hasAccept: boolean;
  hasReject: boolean;
  rejectAsProminent: boolean;
  preTicked: string[];
  cmp?: string;
}

export interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  nodes: { target: string; html: string }[];
  count: number;
}

export interface BrowserHomeResult {
  ok: boolean;
  status: number;
  finalUrl: string;
  html: string;
  requests: { url: string; type: string }[];
  cookies: BrowserCookie[];
  consent: ConsentBannerInfo;
  axe: AxeViolation[];
  consoleErrors: string[];
  loadMs: number;
  globals: { gpcAware: boolean };
}

/** One consent state as the browser saw it; the engine maps requests to vendors. */
export interface RawConsentState {
  state: ConsentStateId;
  ok: boolean;
  clicked?: string;
  /** Third-party request URLs sent after the choice (or during the reload). */
  requests: string[];
  /** Cookies that weren't there before the choice. */
  newCookies: { name: string; domain: string }[];
  bannerShown?: boolean;
  note?: string;
}

type ConsentAction = "accept" | "reject" | "manage" | "save";

/** Runs in the page: finds a cookie-banner control for `action`, tags it and returns its label. */
function markConsentControl(action: ConsentAction): string | null {
  const RE: Record<ConsentAction, RegExp> = {
    accept: /^(accept|allow|agree|i agree|i accept|ok\b|okay|got it|yes)/i,
    reject: /(reject|decline|deny|refuse|necessary only|only necessary|essential only|only essential|strictly necessary|disagree|no,? thanks|do not accept|don'?t allow|continue without)/i,
    manage: /(manage|customi[sz]e|settings|preferences|options|let me choose|more choices|choose)/i,
    save: /(save|confirm|submit|apply|allow selection|accept selected|accept selection|update)/i,
  };
  const ID: Record<ConsentAction, string> = {
    accept: "#onetrust-accept-btn-handler, #CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll, #CybotCookiebotDialogBodyButtonAccept, .cky-btn-accept, .fc-cta-consent, #didomi-notice-agree-button",
    reject: "#onetrust-reject-all-handler, #CybotCookiebotDialogBodyButtonDecline, .cky-btn-reject, #didomi-notice-disagree-button",
    manage: "#onetrust-pc-btn-handler, #CybotCookiebotDialogBodyButtonDetails, .cky-btn-customize, .fc-cta-manage-options, #didomi-notice-learn-more-button",
    save: ".save-preference-btn-handler, #CybotCookiebotDialogBodyLevelButtonLevelOptinAllowallSelection, .cky-btn-preferences, .fc-confirm-choices",
  };
  for (const el of Array.from(document.querySelectorAll("[data-lc-consent]"))) el.removeAttribute("data-lc-consent");
  const roots: (Document | ShadowRoot)[] = [document];
  for (const el of Array.from(document.querySelectorAll("*"))) if (el.shadowRoot) roots.push(el.shadowRoot);
  const visible = (el: Element) => {
    const r = (el as HTMLElement).getBoundingClientRect();
    const st = getComputedStyle(el as HTMLElement);
    return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none";
  };
  const label = (el: Element) => ((el as HTMLElement).innerText || (el as HTMLInputElement).value || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
  const inBanner = (el: Element) => {
    let n: Node | null = el;
    for (let i = 0; i < 10 && n; i++) {
      const t = (n.textContent || "").toLowerCase();
      if (/cookie|consent|privacy|tracking|gdpr/.test(t) && t.length < 8000) return true;
      n = (n as Element).parentElement ?? ((n.getRootNode() as ShadowRoot).host || null);
    }
    return false;
  };
  for (const r of roots) {
    const known = Array.from(r.querySelectorAll(ID[action])).find(visible);
    if (known) {
      known.setAttribute("data-lc-consent", "1");
      return label(known) || action;
    }
  }
  const candidates = roots
    .flatMap((r) => Array.from(r.querySelectorAll("button, [role=button], a, input[type=button], input[type=submit]")))
    .filter((el) => visible(el) && inBanner(el));
  const pick = candidates.find((el) => {
    const t = label(el);
    if (!t || t.length > 40 || !RE[action].test(t)) return false;
    if (action === "accept" && (RE.reject.test(t) || /select/i.test(t))) return false;
    if (action === "save" && /\ball\b/i.test(t)) return false;
    if (action === "manage" && /\b(accept|reject|allow all)\b/i.test(t)) return false;
    return true;
  });
  if (!pick) return null;
  pick.setAttribute("data-lc-consent", "1");
  return label(pick);
}

/** Runs in the page (or a consent-manager iframe): describes the visible cookie banner. */
function detectBanner(wholeDoc: boolean): ConsentBannerInfo {
  const CMP_SELECTORS: [string, string][] = [
    ["#onetrust-banner-sdk", "OneTrust"],
    ["#shopify-pc__banner", "Shopify Customer Privacy"],
    [".truste_box_overlay, #truste-consent-track", "TrustArc"],
    ["#didomi-host", "Didomi"],
    [".fc-consent-root", "Google Funding Choices"],
    ["#axeptio_overlay", "Axeptio"],
    ["#CybotCookiebotDialog", "Cookiebot"],
    [".cky-consent-container", "CookieYes"],
    ["#usercentrics-root", "Usercentrics"],
    ["#termly-code-snippet-support", "Termly"],
    ["#iubenda-cs-banner", "iubenda"],
    [".osano-cm-dialog", "Osano"],
    ["#cc-main, #cc--main, .cc-window", "CookieConsent"],
    [".cmplz-cookiebanner", "Complianz"],
    ["#qc-cmp2-container", "Quantcast"],
    ["[class*='cookie-banner'], [id*='cookie-banner'], [class*='cookie-consent'], [id*='cookie-consent'], [class*='CookieBanner'], [aria-label*='cookie' i]", ""],
  ];
  const isVisible = (el: Element) => {
    const r = (el as HTMLElement).getBoundingClientRect();
    const s = getComputedStyle(el as HTMLElement);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
  };
  let banner: Element | null = null;
  let cmp: string | undefined;
  for (const [sel, name] of CMP_SELECTORS) {
    const el = document.querySelector(sel);
    if (el && isVisible(el)) {
      banner = el;
      cmp = name || undefined;
      break;
    }
  }
  if (!banner && wholeDoc && document.body && isVisible(document.body) && document.body.querySelector("button, [role=button]")) {
    // Inside a consent-manager iframe the whole document is the banner.
    banner = document.body;
  }
  if (!banner) {
    // Heuristic: a visible fixed/sticky element mentioning cookies with buttons.
    const candidates = Array.from(document.querySelectorAll("div, section, aside, dialog, form")).filter((el) => {
      const t = (el.textContent || "").toLowerCase();
      if (!/cookie|consent|tracking/.test(t) || t.length > 3000) return false;
      const s = getComputedStyle(el as HTMLElement);
      return (s.position === "fixed" || s.position === "sticky" || el.tagName === "DIALOG") && isVisible(el) && el.querySelector("button, a[role=button], [role=button]");
    });
    banner = candidates[0] ?? null;
  }
  // Shadow DOM CMPs (e.g. Usercentrics)
  const root: ParentNode | null = banner?.shadowRoot ?? banner;
  if (!banner || !root) return { found: false, text: "", buttons: [], hasAccept: false, hasReject: false, rejectAsProminent: false, preTicked: [], cmp };
  const btnEls = Array.from(root.querySelectorAll("button, a[role=button], [role=button], input[type=button], input[type=submit], a")) as HTMLElement[];
  const buttons = btnEls.filter(isVisible).map((b) => {
    const r = b.getBoundingClientRect();
    const s = getComputedStyle(b);
    const bg = s.backgroundColor;
    const filled = !!bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent";
    return { text: (b.innerText || (b as HTMLInputElement).value || b.getAttribute("aria-label") || "").trim().slice(0, 60), area: Math.round(r.width * r.height), prominent: filled };
  });
  const acceptRe = /^(accept|allow|agree|ok|okay|got it|i agree|i accept|accept all|allow all|yes)/i;
  const rejectRe = /(reject|decline|deny|refuse|necessary only|only necessary|essential only|only essential|disagree|no,? thanks|do not accept|don'?t allow)/i;
  const accept = buttons.find((b) => acceptRe.test(b.text));
  const reject = buttons.find((b) => rejectRe.test(b.text));
  const rejectAsProminent = !!accept && !!reject && reject.area >= accept.area * 0.6 && (reject.prominent || !accept.prominent);
  const preTicked = (Array.from(root.querySelectorAll("input[type=checkbox]")) as HTMLInputElement[])
    .filter((c) => c.checked && !c.disabled)
    .map((c) => (c.closest("label")?.textContent || c.name || c.id || "checkbox").trim().slice(0, 60));
  return {
    found: true,
    text: (banner.textContent || "").replace(/\s+/g, " ").trim().slice(0, 600),
    buttons: buttons.slice(0, 10),
    hasAccept: !!accept,
    hasReject: !!reject,
    rejectAsProminent,
    preTicked,
    cmp,
  };
}

const NO_BANNER: ConsentBannerInfo = { found: false, text: "", buttons: [], hasAccept: false, hasReject: false, rejectAsProminent: false, preTicked: [] };

/** Consent managers that render the banner in their own iframe (Sourcepoint, TrustArc, Didomi, …). */
const CONSENT_FRAME = /sp_message|privacy-mgmt|sourcepoint|consent|cmp|cookie|trustarc|truste|didomi|gdpr/i;
function consentFrames(page: Page): Frame[] {
  return page.frames().filter((f) => f !== page.mainFrame() && CONSENT_FRAME.test(`${f.url()} ${f.name()}`));
}

async function readBanner(page: Page): Promise<ConsentBannerInfo> {
  const main = await bounded(page.evaluate(detectBanner, false), 10_000, NO_BANNER);
  if (main.found) return main;
  for (const f of consentFrames(page)) {
    const visible = await f.frameElement().then((el) => el.isVisible()).catch(() => false);
    if (!visible) continue;
    const info = await bounded(f.evaluate(detectBanner, true), 5_000, NO_BANNER);
    if (info.found && info.buttons.length) return { ...info, cmp: info.cmp ?? cmpFromFrame(f.url()) };
  }
  return main;
}

function cmpFromFrame(u: string): string | undefined {
  if (/sp_message|privacy-mgmt|sourcepoint/i.test(u)) return "Sourcepoint";
  if (/trustarc|truste/i.test(u)) return "TrustArc";
  if (/didomi/i.test(u)) return "Didomi";
  return undefined;
}

async function bannerShowing(page: Page): Promise<boolean> {
  if (await bounded(page.evaluate(bannerOpen), 5_000, false)) return true;
  for (const f of consentFrames(page)) {
    const box = await f.frameElement().then((el) => el.boundingBox()).catch(() => null);
    if (box && box.height > 40 && box.width > 40) return true;
  }
  return false;
}

/** Runs in the page: unticks every optional consent category that is switched on. */
function untickOptional(): number {
  const roots: (Document | ShadowRoot)[] = [document];
  for (const el of Array.from(document.querySelectorAll("*"))) if (el.shadowRoot) roots.push(el.shadowRoot);
  let n = 0;
  for (const r of roots) {
    for (const c of Array.from(r.querySelectorAll("input[type=checkbox]")) as HTMLInputElement[]) {
      if (c.checked && !c.disabled) {
        c.click();
        n++;
      }
    }
    for (const sw of Array.from(r.querySelectorAll("[role=switch][aria-checked=true], [role=checkbox][aria-checked=true]")) as HTMLElement[]) {
      if (sw.getAttribute("aria-disabled") !== "true") {
        sw.click();
        n++;
      }
    }
  }
  return n;
}

/** Runs in the page: is a cookie banner (not just a settings link) showing? */
function bannerOpen(): boolean {
  const sel = "#onetrust-banner-sdk, #CybotCookiebotDialog, .cky-consent-container, #didomi-notice, .fc-consent-root, #iubenda-cs-banner, .osano-cm-dialog, .cmplz-cookiebanner, #qc-cmp2-container, #usercentrics-root, [class*='cookie-banner'], [id*='cookie-banner'], [class*='cookie-consent'], [id*='cookie-consent']";
  return Array.from(document.querySelectorAll(sel)).some((el) => {
    const host = el.shadowRoot?.firstElementChild ?? el;
    const r = (host as HTMLElement).getBoundingClientRect();
    const st = getComputedStyle(host as HTMLElement);
    return r.width > 0 && r.height > 40 && st.visibility !== "hidden" && st.display !== "none" && st.opacity !== "0";
  });
}

/** Resolve to `fallback` if `p` takes longer than `ms` (page scripts and huge DOMs can stall evaluate/axe). */
export function bounded<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p.catch(() => fallback),
    new Promise<T>((resolve) => {
      timer = setTimeout(() => resolve(fallback), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function hostIsPrivate(
  host: string,
  resolve: NonNullable<GuardedProxyOptions["resolve"]> = (hostname) => dns.lookup(hostname, { all: true }),
  isBlocked: NonNullable<GuardedProxyOptions["isBlocked"]> = isPrivateAddress,
): Promise<boolean> {
  const hostname = host.replace(/^\[(.*)\]$/, "$1");
  if (net.isIP(hostname)) {
    try {
      return isBlocked(hostname);
    } catch {
      return true;
    }
  }
  try {
    const addresses = await resolve(hostname);
    return addresses.length === 0 || addresses.some(({ address }) => isBlocked(address));
  } catch {
    return true;
  }
}

/** @internal */
export interface BrowserSessionOptions {
  signal?: AbortSignal;
  proxyOptions?: GuardedProxyOptions;
  routeHostIsPrivate?: (host: string) => Promise<boolean>;
}

async function newGuardedContext(
  browser: Browser,
  allowPrivate: boolean,
  proxyOptions?: GuardedProxyOptions,
  routeHostIsPrivate?: (host: string) => Promise<boolean>,
): Promise<BrowserContext> {
  const context = await browser.newContext({
    userAgent: USER_AGENT,
    viewport: { width: 1280, height: 800 },
    locale: "en-GB",
    serviceWorkers: "block",
    acceptDownloads: false,
    permissions: [],
    javaScriptEnabled: true,
    ignoreHTTPSErrors: false,
  });
  // Some TS runners (tsx/esbuild keepNames) wrap functions passed to page.evaluate in a
  // `__name()` helper that doesn't exist in the page; define a no-op so they still run.
  await context.addInitScript("globalThis.__name = globalThis.__name || ((f) => f);");
  context.on("page", (page) => page.on("dialog", (d) => void d.dismiss().catch(() => {})));
  await context.route("**/*", async (route) => {
    const req = route.request();
    let host = "";
    try {
      host = new URL(req.url()).hostname;
    } catch {
      return route.abort();
    }
    if (req.method() !== "GET" && req.method() !== "HEAD" && req.method() !== "POST") return route.abort();
    if (!allowPrivate && (await (routeHostIsPrivate?.(host) ?? hostIsPrivate(host, proxyOptions?.resolve, proxyOptions?.isBlocked)))) {
      return route.abort("blockedbyclient");
    }
    if (["media"].includes(req.resourceType())) return route.abort();
    return route.continue();
  });
  return context;
}

export class BrowserSession {
  private closePromise?: Promise<void>;

  private constructor(
    private browser: Browser,
    private context: BrowserContext,
    private allowPrivate: boolean,
    private proxy?: GuardedProxy,
    private options: BrowserSessionOptions = {},
  ) {
    options.signal?.addEventListener("abort", this.onAbort, { once: true });
  }

  private onAbort = () => {
    void this.close();
  };

  static async open(allowPrivate: boolean, options: BrowserSessionOptions = {}): Promise<BrowserSession | null> {
    if (process.env.SCANNER_DISABLE_BROWSER === "true") return null;
    let proxy: GuardedProxy | undefined;
    let browser: Browser | undefined;
    let context: BrowserContext | undefined;
    const closeOpenedResources = async () => {
      await context?.close().catch(() => {});
      await browser?.close().catch(() => {});
      await proxy?.close().catch(() => {});
    };
    const onAbort = () => {
      void closeOpenedResources();
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });
    try {
      if (!allowPrivate) proxy = await startGuardedProxy(options.proxyOptions);
      if (options.signal?.aborted) {
        await closeOpenedResources();
        return null;
      }
      const { chromium } = await import("playwright");
      browser = await chromium.launch({
        headless: true,
        ...(proxy ? { proxy: { server: proxy.url, bypass: "<-loopback>" } } : {}),
        args: [
          "--disable-dev-shm-usage",
          "--no-first-run",
          "--disable-extensions",
          "--disable-background-networking",
          "--mute-audio",
          ...(proxy ? ["--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "--dns-prefetch-disable"] : []),
        ],
      });
      if (options.signal?.aborted) {
        await closeOpenedResources();
        return null;
      }
      context = await newGuardedContext(browser, allowPrivate, options.proxyOptions, options.routeHostIsPrivate);
      if (options.signal?.aborted) {
        await closeOpenedResources();
        return null;
      }
      return new BrowserSession(browser, context, allowPrivate, proxy, options);
    } catch {
      await closeOpenedResources();
      return null;
    } finally {
      options.signal?.removeEventListener("abort", onAbort);
    }
  }

  get blockedHosts(): string[] {
    return this.proxy?.blocked ?? [];
  }

  /**
   * Accept all, reject all and customise (untick everything optional), each in its own fresh
   * profile, then reload after accept and reject. Runs only when a banner was found.
   */
  async consentJourney(url: string, siteHost: string): Promise<RawConsentState[]> {
    const runs = await Promise.all([
      this.consentRun(url, siteHost, "accept_all", "reload_after_accept"),
      this.consentRun(url, siteHost, "reject_all", "reload_after_reject"),
      this.consentRun(url, siteHost, "customise", null),
    ]);
    return runs.flat();
  }

  private async consentRun(url: string, siteHost: string, state: "accept_all" | "reject_all" | "customise", reloadState: ConsentStateId | null): Promise<RawConsentState[]> {
    const ctx = await newGuardedContext(this.browser, this.allowPrivate, this.options.proxyOptions, this.options.routeHostIsPrivate).catch(() => null);
    if (!ctx) return [{ state, ok: false, requests: [], newCookies: [], note: "The browser couldn't open a fresh profile." }];
    const page = await ctx.newPage();
    const site = siteHost.replace(/^www\./, "");
    const thirdParty = (u: string) => {
      try {
        const h = new URL(u).hostname;
        return h !== site && !h.endsWith(`.${site}`);
      } catch {
        return false;
      }
    };
    let sink: string[] | null = null;
    page.on("request", (r) => {
      // Video files are content, not tracking; they're aborted anyway.
      if (sink && sink.length < 400 && r.resourceType() !== "media" && thirdParty(r.url())) sink.push(r.url());
    });
    const settle = async (ms: number) => {
      await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
      await page.waitForTimeout(ms);
    };
    const click = async (action: ConsentAction) => {
      let text: string | null = null;
      let frame: Frame = page.mainFrame();
      for (const f of [page.mainFrame(), ...consentFrames(page)]) {
        text = await bounded(f.evaluate(markConsentControl, action), 5_000, null);
        if (text) {
          frame = f;
          break;
        }
      }
      if (!text) return null;
      const target = frame.locator("[data-lc-consent='1']").first();
      const clicked = await target
        .click({ timeout: 4_000 })
        .then(() => true)
        .catch(() => bounded(target.evaluate((el) => (el as HTMLElement).click()).then(() => true), 5_000, false));
      return clicked ? text : null;
    };
    const cookieKeys = async () => new Set((await ctx.cookies()).map((c) => `${c.name}|${c.domain}`));
    const newCookies = async (before: Set<string>) => (await ctx.cookies()).filter((c) => !before.has(`${c.name}|${c.domain}`)).map((c) => ({ name: c.name, domain: c.domain }));
    const out: RawConsentState[] = [];
    try {
      await page.goto(url, { waitUntil: "load", timeout: 25_000 });
      await settle(1_500);
      const before = await cookieKeys();
      const after: string[] = [];
      sink = after;
      let clicked: string | null = null;
      if (state === "customise") {
        const opened = await click("manage");
        if (opened) {
          await page.waitForTimeout(1_500);
          let unticked = 0;
          for (const f of [page.mainFrame(), ...consentFrames(page)]) unticked += await bounded(f.evaluate(untickOptional), 5_000, 0);
          const saved = await click("save");
          clicked = saved ? `${opened} → ${unticked ? `untick ${unticked} option${unticked === 1 ? "" : "s"} → ` : ""}${saved}` : null;
        }
      } else {
        clicked = await click(state === "accept_all" ? "accept" : "reject");
      }
      if (!clicked) {
        sink = null;
        const what = state === "accept_all" ? "an accept button" : state === "reject_all" ? "a reject button" : "a way to customise and save choices";
        return [{ state, ok: false, requests: [], newCookies: [], note: `We couldn't find ${what} in the cookie banner.` }];
      }
      await settle(2_000);
      sink = null;
      out.push({ state, ok: true, clicked, requests: after, newCookies: await newCookies(before) });
      if (reloadState) {
        const reload: string[] = [];
        sink = reload;
        await page.reload({ waitUntil: "load", timeout: 25_000 });
        await settle(1_500);
        sink = null;
        const shown = await bannerShowing(page);
        out.push({ state: reloadState, ok: true, requests: reload, newCookies: await newCookies(before), bannerShown: shown });
      }
    } catch {
      if (!out.length) out.push({ state, ok: false, requests: [], newCookies: [], note: "The page didn't load in time to test this choice." });
    } finally {
      await ctx.close().catch(() => {});
    }
    return out;
  }

  async close() {
    this.options.signal?.removeEventListener("abort", this.onAbort);
    if (!this.closePromise) {
      this.closePromise = (async () => {
        await this.context.close().catch(() => {});
        await this.browser.close().catch(() => {});
        await this.proxy?.close().catch(() => {});
      })();
    }
    await this.closePromise;
  }

  /** Render any page and return its DOM (used for client-rendered SPAs). */
  async render(url: string): Promise<{ status: number; finalUrl: string; html: string } | null> {
    const page = await this.context.newPage().catch(() => null);
    if (!page) return null;
    try {
      const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20_000 });
      await page.waitForLoadState("networkidle", { timeout: 6_000 }).catch(() => {});
      const html = await bounded(page.content(), 10_000, "");
      return html ? { status: res?.status() ?? 0, finalUrl: page.url(), html } : null;
    } catch {
      return null;
    } finally {
      await page.close().catch(() => {});
    }
  }

  /** Full instrumented load of the homepage. */
  async inspectHome(url: string, siteHost: string, axeSource: string | null): Promise<BrowserHomeResult> {
    const page = await this.context.newPage();
    const requests: { url: string; type: string }[] = [];
    const consoleErrors: string[] = [];
    page.on("request", (r) => {
      if (requests.length < 3_000) requests.push({ url: r.url(), type: r.resourceType() });
    });
    page.on("console", (m) => {
      if (m.type() === "error" && consoleErrors.length < 20) consoleErrors.push(m.text().slice(0, 300));
    });
    page.on("pageerror", (e) => {
      if (consoleErrors.length < 20) consoleErrors.push(`Uncaught: ${e.message.slice(0, 300)}`);
    });
    const started = Date.now();
    let status = 0;
    try {
      const res = await page.goto(url, { waitUntil: "load", timeout: 25_000 });
      status = res?.status() ?? 0;
      // Many tags fire shortly after load; give them time without interacting.
      await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
      await page.waitForTimeout(2_500);
    } catch {
      /* partial load still useful */
    }
    const loadMs = Date.now() - started;

    const cookies = (await this.context.cookies()).map((c) => ({
      name: c.name,
      value: c.value,
      domain: c.domain,
      firstParty: c.domain.replace(/^\./, "").endsWith(siteHost.replace(/^www\./, "")),
      expires: c.expires,
      httpOnly: c.httpOnly,
      secure: c.secure,
      sameSite: c.sameSite,
    }));

    const consent = await readBanner(page);


    let axe: AxeViolation[] = [];
    if (axeSource) {
      try {
        await bounded(page.addScriptTag({ content: axeSource }), 10_000, null);
        axe = await bounded(page.evaluate(async () => {
          // @ts-expect-error axe is injected
          const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] }, resultTypes: ["violations"] });
          return r.violations.map((v: { id: string; impact: string | null; help: string; nodes: { target: string[]; html: string }[] }) => ({
            id: v.id,
            impact: v.impact,
            help: v.help,
            count: v.nodes.length,
            nodes: v.nodes.slice(0, 5).map((n) => ({ target: n.target.join(" "), html: n.html.slice(0, 200) })),
          }));
        }), 30_000, [] as AxeViolation[]);
      } catch {
        axe = [];
      }
    }

    const html = await bounded(page.content(), 10_000, "");
    const finalUrl = page.url();
    await page.close().catch(() => {});
    return { ok: status > 0 && status < 400, status, finalUrl, html, requests, cookies, consent, axe, consoleErrors, loadMs, globals: { gpcAware: /globalPrivacyControl/.test(html) } };
  }
}
