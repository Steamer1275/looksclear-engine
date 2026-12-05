import { createHmac } from "node:crypto";
import dns from "node:dns/promises";
import { finding } from "../engine/context";
import { guardedFetch, registrableDomain, sameSite, USER_AGENT } from "../engine/net";
import type { Evidence } from "../types";
import type { Detector } from "./generic";
import { fingerprintSecret } from "./security";

// ---------------------------------------------------------------------------
// Supply chain
// ---------------------------------------------------------------------------

const PUBLIC_CDNS = ["cdnjs.cloudflare.com", "cdn.jsdelivr.net", "unpkg.com", "code.jquery.com", "stackpath.bootstrapcdn.com", "maxcdn.bootstrapcdn.com", "cdn.skypack.dev", "esm.sh", "ajax.googleapis.com", "ajax.aspnetcdn.com", "cdn.statically.io", "rawcdn.githack.com", "cdn.rawgit.com"];

/** Domains taken over and used to serve malicious code (2024 polyfill.io campaign and related). */
const COMPROMISED = ["polyfill.io", "polyfill.com", "polyfillcache.com", "bootcdn.net", "bootcss.com", "staticfile.net", "staticfile.org", "unionadjs.com", "xhsbpza.com", "union.macoms.la", "newcrbpc.com"];

function hostOf(u: string): string {
  try {
    return new URL(u).hostname.toLowerCase();
  } catch {
    return "";
  }
}

const matchesHost = (host: string, list: string[]) => list.some((d) => host === d || host.endsWith(`.${d}`));

// ---------------------------------------------------------------------------
// JWT
// ---------------------------------------------------------------------------

/** Defaults from tutorials, templates and jwt.io. Tested offline against tokens we were sent; nothing is sent to the site. */
const WEAK_JWT_SECRETS = [
  "secret", "secretkey", "secret_key", "secret-key", "secret123", "mysecret", "my_secret", "my-secret", "mysecretkey", "supersecret", "super-secret", "super_secret_key",
  "your-secret", "your_secret", "your-secret-key", "your_secret_key", "your-secret-key-here", "your-256-bit-secret", "your_jwt_secret", "your-jwt-secret",
  "jwt_secret", "jwtsecret", "jwt-secret", "JWT_SECRET", "SECRET_KEY", "changeme", "change-me", "changethis", "change_this_secret", "replace-me", "replaceme",
  "password", "123456", "12345678", "1234567890", "test", "testing", "dev", "development", "default", "key", "token", "jwt", "admin", "qwerty", "shhhhh", "keyboard cat", "s3cr3t", "nextauth_secret",
];

const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g;
const JWT_SECRET_ASSIGN = /\b(jwt[_-]?secret|jwtSecret|JWT_SECRET|secretOrPrivateKey|secretOrKey|signingKey|NEXTAUTH_SECRET|AUTH_SECRET|SESSION_SECRET|TOKEN_SECRET)\b["']?\s*[:=]\s*["'`]([^"'`\s]{8,})["'`]/g;

function decodePart(p: string): Record<string, unknown> | null {
  try {
    return JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export function analyseJwt(token: string): { problem: "none" | "weak"; detail: string } | null {
  const [h, p, sig] = token.split(".");
  const header = decodePart(h);
  const payload = decodePart(p);
  if (!header || !payload || typeof header.alg !== "string") return null;
  const alg = header.alg.toUpperCase();
  if (alg === "NONE") return { problem: "none", detail: "JWT with alg \"none\" (unsigned)" };
  const algo = { HS256: "sha256", HS384: "sha384", HS512: "sha512" }[alg];
  if (!algo || !sig) return null;
  for (const secret of WEAK_JWT_SECRETS) {
    const expected = createHmac(algo, secret).update(`${h}.${p}`).digest("base64url");
    if (expected === sig) return { problem: "weak", detail: `${alg} JWT signed with a well-known default secret from public wordlists` };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Subdomain takeover fingerprints (from can-i-take-over-xyz, services marked vulnerable)
// ---------------------------------------------------------------------------

interface TakeoverService {
  name: string;
  cname: RegExp;
  body?: RegExp;
  /** Takeover is possible when the CNAME target itself no longer resolves. */
  nxdomain?: boolean;
}

const TAKEOVER: TakeoverService[] = [
  { name: "GitHub Pages", cname: /\.github\.io$/, body: /There isn't a GitHub Pages site here/i },
  { name: "Heroku", cname: /\.(herokuapp\.com|herokudns\.com|herokussl\.com)$/, body: /No such app|herokucdn\.com\/error-pages\/no-such-app/i },
  { name: "AWS S3", cname: /\.s3[.-]([a-z0-9-]+\.)?amazonaws\.com$|\.s3-website[.-]/, body: /NoSuchBucket|The specified bucket does not exist/i },
  { name: "Azure", cname: /\.(azurewebsites\.net|cloudapp\.net|cloudapp\.azure\.com|trafficmanager\.net|blob\.core\.windows\.net|azureedge\.net|azure-api\.net|azurefd\.net)$/, nxdomain: true },
  { name: "Netlify", cname: /\.netlify\.(app|com)$/, body: /Not Found - Request ID/i },
  { name: "Vercel", cname: /\.vercel\.app$|cname\.vercel-dns\.com$/, body: /DEPLOYMENT_NOT_FOUND|The deployment could not be found/i },
  { name: "Shopify", cname: /\.myshopify\.com$/, body: /Sorry, this shop is currently unavailable|Only one step left!/i },
  { name: "Surge.sh", cname: /\.surge\.sh$/, body: /project not found/i },
  { name: "Ghost", cname: /\.ghost\.io$/, body: /Site unavailable\.|Failed to resolve DNS path for this host/i },
  { name: "Read the Docs", cname: /\.readthedocs\.io$/, body: /unknown to Read the Docs/i },
  { name: "Bitbucket", cname: /\.bitbucket\.io$/, body: /Repository not found/i },
  { name: "WordPress.com", cname: /\.wordpress\.com$/, body: /Do you want to register/i },
  { name: "Tumblr", cname: /domains\.tumblr\.com$/, body: /Whatever you were looking for doesn't currently exist at this address/i },
  { name: "Pantheon", cname: /\.pantheonsite\.io$/, body: /The gods are wise, but do not know of the site which you seek/i },
  { name: "Fly.io", cname: /\.fly\.dev$/, nxdomain: true },
  { name: "Webflow", cname: /proxy-ssl\.webflow\.com$|proxy\.webflow\.com$/, body: /The page you are looking for doesn't exist or has been moved/i },
  { name: "Help Scout", cname: /\.helpscoutdocs\.com$/, body: /No settings were found for this company/i },
  { name: "Zendesk", cname: /\.zendesk\.com$/, body: /Help Center Closed/i },
  { name: "Unbounce", cname: /unbouncepages\.com$/, body: /The requested URL was not found on this server/i },
  { name: "Agile CRM", cname: /\.agilecrm\.com$/, body: /Sorry, this page is no longer available/i },
];

async function resolves(host: string): Promise<boolean> {
  try {
    await dns.lookup(host);
    return true;
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return !(code === "ENOTFOUND" || code === "ENODATA");
  }
}

async function cnameOf(host: string): Promise<string | null> {
  try {
    const c = await dns.resolveCname(host);
    return c[0]?.toLowerCase().replace(/\.$/, "") ?? null;
  } catch {
    return null;
  }
}

async function crtShSubdomains(domain: string): Promise<string[]> {
  try {
    const res = await fetch(`https://crt.sh/?q=${encodeURIComponent(`%.${domain}`)}&output=json`, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return [];
    const rows = (await res.json()) as { name_value: string }[];
    const names = new Set<string>();
    for (const r of rows) for (const n of r.name_value.split("\n")) if (!n.includes("*") && n.endsWith(domain)) names.add(n.toLowerCase());
    return [...names].slice(0, 80);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Detectors
// ---------------------------------------------------------------------------

const REDIRECT_PARAMS = /^(redirect|redirect_uri|redirect_url|redirectto|redirect_to|next|return|returnto|return_to|returnurl|return_url|continue|dest|destination|goto|go|target|forward|callback|callbackurl|r|u|url|out|exit)$/i;
const CANARY = "https://looksclear-redirect-check.invalid/";

export const appsecDetectors: Record<string, Detector> = {
  "appsec.missing_sri": (ctx, rule) => {
    const ev: Evidence[] = [];
    const seen = new Set<string>();
    for (const p of ctx.pages) {
      for (const s of p.scripts) {
        if (!s.src || seen.has(s.src)) continue;
        if (matchesHost(hostOf(s.src), PUBLIC_CDNS) && !s.attrs.integrity) {
          seen.add(s.src);
          ev.push({ url: p.finalUrl, detail: s.src.slice(0, 140) });
        }
      }
    }
    return ev.length ? [finding(rule, ev.slice(0, 6), { confidence: 0.9, severity: ev.length >= 3 ? "medium" : "low" })] : [];
  },

  "appsec.compromised_cdn": (ctx, rule) => {
    const urls = new Set<string>();
    for (const p of ctx.pages) for (const s of p.scripts) if (s.src && matchesHost(hostOf(s.src), COMPROMISED)) urls.add(s.src);
    for (const r of ctx.browser?.requests ?? []) if (matchesHost(hostOf(r.url), COMPROMISED)) urls.add(r.url);
    return urls.size ? [finding(rule, [...urls].slice(0, 4).map((u) => ({ detail: u.slice(0, 140) })), { confidence: 0.95 })] : [];
  },

  "appsec.jwt": (ctx, rule) => {
    const ev: Evidence[] = [];
    const seen = new Set<string>();
    const sources: { url: string; text: string }[] = [
      ...ctx.pages.map((p) => ({ url: p.finalUrl, text: p.html })),
      ...ctx.assets.filter((a) => a.kind === "js").map((a) => ({ url: a.url, text: a.content })),
      ...(ctx.browser?.cookies ?? []).map((c) => ({ url: `cookie ${c.name}`, text: c.value ?? "" })),
      ...ctx.pages.flatMap((p) => p.setCookies.map((sc) => ({ url: `Set-Cookie ${sc.split("=")[0]}`, text: sc }))),
    ];
    for (const s of sources) {
      for (const m of s.text.matchAll(JWT_RE)) {
        if (seen.has(m[0])) continue;
        seen.add(m[0]);
        const r = analyseJwt(m[0]);
        if (r) ev.push({ url: s.url, detail: `${r.detail} (fingerprint ${fingerprintSecret(m[0])})` });
      }
      if (!s.url.startsWith("cookie") && !s.url.startsWith("Set-Cookie")) {
        for (const m of s.text.matchAll(JWT_SECRET_ASSIGN)) {
          if (/process\.env|import\.meta|^\$\{|example|placeholder|your[-_]/i.test(m[2])) continue;
          ev.push({ url: s.url, detail: `${m[1]} hardcoded in front-end code (fingerprint ${fingerprintSecret(m[2])})` });
        }
      }
    }
    return ev.length ? [finding(rule, ev.slice(0, 6), { confidence: 0.9 })] : [];
  },

  "appsec.subdomain_takeover": async (ctx, rule) => {
    if (ctx.isLocal) return [];
    const hosts = new Set<string>();
    const add = (u: string) => {
      const h = hostOf(u);
      if (h && h !== ctx.hostname && registrableDomain(h) === ctx.domain) hosts.add(h);
    };
    for (const p of ctx.pages) {
      for (const l of p.links) add(l.href);
      for (const s of p.scripts) if (s.src) add(s.src);
      for (const i of p.images) add(i.src);
      for (const f of p.iframes) add(f);
      for (const s of p.stylesheets) add(s);
    }
    if (ctx.options.mode === "verified") for (const h of await crtShSubdomains(ctx.domain)) if (h !== ctx.hostname) hosts.add(h);
    const limit = ctx.options.mode === "verified" ? 60 : 12;
    const ev: Evidence[] = [];
    let severity: "critical" | "high" | "medium" = "medium";
    for (const host of [...hosts].slice(0, limit)) {
      const cname = await cnameOf(host);
      if (!cname) continue;
      const svc = TAKEOVER.find((t) => t.cname.test(cname));
      const targetResolves = await resolves(cname);
      if (svc?.nxdomain && !targetResolves) {
        severity = "critical";
        ev.push({ detail: `${host} → ${cname} (${svc.name}): target no longer exists` });
        continue;
      }
      if (svc?.body && targetResolves) {
        const res = (await ctx.http.get(`https://${host}/`, { maxBytes: 200_000 }).catch(() => null)) ?? (await ctx.http.get(`http://${host}/`, { maxBytes: 200_000 }).catch(() => null));
        if (res && svc.body.test(res.body)) {
          severity = "critical";
          ev.push({ url: `https://${host}/`, detail: `${host} → ${cname} (${svc.name}): the service says this project doesn't exist` });
          continue;
        }
      }
      if (!targetResolves) {
        if (severity !== "critical") severity = "high";
        ev.push({ detail: `${host} → ${cname}: CNAME points at a name that doesn't resolve (dangling DNS)` });
      }
    }
    return ev.length ? [finding(rule, ev, { severity, confidence: severity === "critical" ? 0.9 : 0.6 })] : [];
  },

  "appsec.client_price": (ctx, rule) => {
    const ev: Evidence[] = [];
    for (const p of ctx.pages) {
      for (const f of p.forms) {
        const priceField = f.fields.find((fl) => (fl.type === "hidden" || fl.type === "number" || fl.type === "text") && /^(price|amount|total|unit_?price|item_?price|cost|subtotal|amount_?1|grand_?total)$|\[(price|amount|total)\]$/i.test(fl.name));
        if (priceField && !/search|filter|min|max|range/i.test(`${f.action} ${priceField.name}`)) {
          ev.push({ url: p.finalUrl, detail: `Form posts a "${priceField.name}" field to ${f.action.slice(0, 80)}` });
        }
      }
    }
    return ev.length ? [finding(rule, ev.slice(0, 4), { confidence: 0.55, note: "We can't see your server code. If it looks the price up itself and ignores this field, you can mark this resolved." })] : [];
  },

  "appsec.open_redirect": async (ctx, rule) => {
    const candidates: { url: URL; param: string }[] = [];
    const seen = new Set<string>();
    for (const p of ctx.pages) {
      for (const l of p.links) {
        if (!/^https?:/.test(l.href) || !sameSite(l.href, ctx.origin)) continue;
        let u: URL;
        try {
          u = new URL(l.href);
        } catch {
          continue;
        }
        for (const [k, v] of u.searchParams) {
          // A full URL pointing back at the same site usually means an allow-list is in use.
          const target = v.startsWith("//") ? `https:${v}` : v;
          if (REDIRECT_PARAMS.test(k) && /^(https?:)?\/\//i.test(v) && !sameSite(target, u.toString())) {
            const key = `${u.origin}${u.pathname}?${k}`;
            if (!seen.has(key)) {
              seen.add(key);
              candidates.push({ url: u, param: k });
            }
          }
        }
      }
    }
    if (!candidates.length) return [];
    // Verified owners only: send one request with a harmless canary and see whether we're redirected to it.
    if (ctx.options.mode === "verified") {
      const confirmed: Evidence[] = [];
      for (const c of candidates.slice(0, 5)) {
        const test = new URL(c.url);
        test.searchParams.set(c.param, CANARY);
        const res = await ctx.http.get(test.toString(), { followRedirects: false, maxBytes: 20_000 }).catch(() => null);
        if (res && res.status >= 300 && res.status < 400 && (res.headers["location"] ?? "").startsWith(CANARY)) confirmed.push({ url: test.toString(), detail: `Redirects to any address passed in "${c.param}"` });
      }
      if (confirmed.length) return [finding(rule, confirmed, { severity: "high", confidence: 0.95, note: "Confirmed on your verified site with a harmless test address." })];
    }
    return [finding(rule, candidates.slice(0, 4).map((c) => ({ url: c.url.toString().slice(0, 160), detail: `"${c.param}" carries a full URL` })), { confidence: 0.5 })];
  },

  "appsec.sms_pumping": (ctx, rule) => {
    if (ctx.vendors.some((v) => v.category === "captcha")) return [];
    const ev: Evidence[] = [];
    for (const p of ctx.pages) {
      for (const f of p.forms) {
        const tel = f.fields.some((fl) => !fl.hidden && (fl.type === "tel" || /phone|mobile/.test(`${fl.name} ${fl.id} ${fl.autocomplete}`)));
        if (tel && /((send|text|sms) (me )?(a |the )?(code|otp|link|verification)|verify (your )?(phone|number|mobile)|one[- ]time (code|password|passcode)|we('ll| will) text you)/i.test(f.text)) {
          ev.push({ url: p.finalUrl, detail: "Phone form that sends a code, with no CAPTCHA or Turnstile detected" });
        }
      }
    }
    return ev.length ? [finding(rule, ev.slice(0, 3), { confidence: 0.55, note: "Server-side rate limits don't show up in a scan. If you already limit sends per number and IP, you can mark this resolved." })] : [];
  },

  "appsec.backend_exposure": async (ctx, rule) => {
    if (ctx.options.mode !== "verified") return [];
    const text = [...ctx.pages.map((p) => p.html), ...ctx.assets.filter((a) => a.kind === "js").map((a) => a.content)].join("\n");
    const ev: Evidence[] = [];
    const get = async (url: string, headers: Record<string, string> = {}) => {
      try {
        return await guardedFetch(url, !!ctx.options.allowPrivateTargets, { "user-agent": USER_AGENT, ...headers }, 500_000);
      } catch {
        return null;
      }
    };

    // Supabase: find the project URL and the public (anon/publishable) key the site already ships.
    const sbUrl = text.match(/https:\/\/([a-z0-9]{20})\.supabase\.co/)?.[0];
    let anon = text.match(/\bsb_publishable_[A-Za-z0-9_-]{20,}/)?.[0];
    if (!anon) {
      for (const m of text.matchAll(JWT_RE)) {
        const payload = decodePart(m[0].split(".")[1]);
        if (payload?.role === "anon" && String(payload?.iss ?? "").includes("supabase")) {
          anon = m[0];
          break;
        }
      }
    }
    if (sbUrl && anon) {
      const headers: Record<string, string> = anon.startsWith("sb_") ? { apikey: anon } : { apikey: anon, authorization: `Bearer ${anon}` };
      const spec = await get(`${sbUrl}/rest/v1/`, headers);
      let tables: string[] = [];
      try {
        tables = Object.keys((JSON.parse(spec?.body ?? "{}") as { paths?: Record<string, unknown> }).paths ?? {})
          .filter((p) => p !== "/" && !p.startsWith("/rpc/"))
          .map((p) => p.slice(1));
      } catch {
        tables = [];
      }
      for (const t of tables.slice(0, 25)) {
        // limit=1, rows are discarded: we only record that the table is readable.
        const r = await get(`${sbUrl}/rest/v1/${encodeURIComponent(t)}?select=*&limit=1`, headers);
        if (r?.status === 200 && /^\s*\[\s*\{/.test(r.body)) ev.push({ detail: `Supabase table "${t}" returns rows to anyone with your public key` });
      }
      const buckets = await get(`${sbUrl}/storage/v1/bucket`, headers);
      if (buckets?.status === 200) {
        try {
          const list = JSON.parse(buckets.body) as { name: string; public: boolean }[];
          for (const b of list) ev.push({ detail: `Storage bucket "${b.name}" is listable${b.public ? " and public" : ""} with your public key` });
        } catch {
          /* ignore */
        }
      }
    }

    // Firebase Realtime Database open read.
    const fbDb = text.match(/https:\/\/[a-z0-9-]+(-default-rtdb)?\.(firebaseio\.com|[a-z0-9-]+\.firebasedatabase\.app)/)?.[0];
    const fbProject = text.match(/projectId["']?\s*:\s*["']([a-z0-9-]+)["']/)?.[1];
    const dbUrls = [fbDb, fbProject ? `https://${fbProject}-default-rtdb.firebaseio.com` : undefined].filter(Boolean) as string[];
    for (const u of [...new Set(dbUrls)]) {
      const r = await get(`${u}/.json?shallow=true`);
      if (r?.status === 200 && r.body.trim() !== "null" && !/permission denied/i.test(r.body)) ev.push({ detail: `Firebase Realtime Database at ${new URL(u).hostname} is readable without signing in` });
    }
    return ev.length ? [finding(rule, ev.slice(0, 12), { confidence: 0.95, note: "Tested read-only on your verified site. No row data was stored." })] : [];
  },

  "appsec.verified_exposures": async (ctx, rule) => {
    if (ctx.options.mode !== "verified") return [];
    const checks: [string, RegExp][] = [
      ["/.git/HEAD", /^ref: refs\//m],
      ["/.git/config", /\[core\]/],
      ["/.env", /^[A-Z_][A-Z0-9_]*\s*=/m],
      ["/.env.local", /^[A-Z_][A-Z0-9_]*\s*=/m],
      ["/.env.production", /^[A-Z_][A-Z0-9_]*\s*=/m],
      ["/.svn/entries", /^\d+\s*$/m],
      ["/.DS_Store", /Bud1/],
    ];
    const ev: Evidence[] = [];
    for (const [path, sig] of checks) {
      const res = await ctx.http.get(`${ctx.origin}${path}`, { maxBytes: 16_384, accept: "*/*" }).catch(() => null);
      if (res && res.status === 200 && !/text\/html/i.test(res.contentType) && sig.test(res.body)) ev.push({ url: `${ctx.origin}${path}`, detail: "Publicly served (contents not stored)" });
    }
    return ev.length ? [finding(rule, ev, { confidence: 0.95 })] : [];
  },
};
