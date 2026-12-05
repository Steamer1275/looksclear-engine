import { createHash } from "node:crypto";
import { finding, hasLinkOrPage, type ScanContext } from "../engine/context";
import { sameSite } from "../engine/net";
import type { Evidence } from "../types";
import type { Detector } from "./generic";

/**
 * Secret patterns (gitleaks-style). We NEVER store the matched secret: evidence keeps
 * the kind, the file URL and a fingerprint (4-char prefix + SHA-256 prefix).
 */
export const SECRET_PATTERNS: { kind: string; re: RegExp; severity: "critical" | "high"; validate?: (m: string) => boolean }[] = [
  { kind: "Stripe secret key", re: /\b(sk|rk)_live_[0-9a-zA-Z]{20,}\b/g, severity: "critical" },
  { kind: "Stripe test secret key", re: /\bsk_test_[0-9a-zA-Z]{20,}\b/g, severity: "high" },
  { kind: "OpenAI API key", re: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{16,}T3BlbkFJ[A-Za-z0-9_-]{16,}\b/g, severity: "critical" },
  { kind: "OpenAI project key", re: /\bsk-proj-[A-Za-z0-9_-]{40,}\b/g, severity: "critical" },
  { kind: "Anthropic API key", re: /\bsk-ant-(?:api|admin)\d{2}-[A-Za-z0-9_-]{60,}\b/g, severity: "critical" },
  { kind: "Supabase secret key", re: /\bsb_secret_[A-Za-z0-9_-]{20,}\b/g, severity: "critical" },
  {
    kind: "Supabase service-role JWT",
    re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    severity: "critical",
    validate: (m) => {
      try {
        const payload = JSON.parse(Buffer.from(m.split(".")[1], "base64url").toString("utf8"));
        return payload?.role === "service_role";
      } catch {
        return false;
      }
    },
  },
  { kind: "AWS access key ID", re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g, severity: "high" },
  { kind: "GitHub token", re: /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/g, severity: "critical" },
  { kind: "Slack token", re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, severity: "high" },
  { kind: "SendGrid API key", re: /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/g, severity: "critical" },
  { kind: "Resend API key", re: /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}\b/g, severity: "critical" },
  { kind: "Mailgun API key", re: /\bkey-[0-9a-f]{32}\b/g, severity: "high" },
  { kind: "Replicate API token", re: /\br8_[A-Za-z0-9]{37}\b/g, severity: "critical" },
  { kind: "Hugging Face token", re: /\bhf_[A-Za-z0-9]{34,}\b/g, severity: "high" },
  { kind: "Groq API key", re: /\bgsk_[A-Za-z0-9]{48,}\b/g, severity: "critical" },
  // Requires actual key material: crypto libraries contain the bare header string for parsing PEM files.
  { kind: "Private key", re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----(?:\\n|\s)+[A-Za-z0-9+/=]{64,}(?:(?:\\n|\s)+[A-Za-z0-9+/=]{16,}){2,}/g, severity: "critical" },
  {
    kind: "Database connection string with password",
    re: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?):\/\/[^:\s"'`/@]+:[^@\s"'`]{3,}@[^\s"'`]+/g,
    severity: "critical",
    validate: (m) => !/user(name)?:pass(word)?@|<password>|\$\{|localhost|127\.0\.0\.1|example/i.test(m),
  },
  { kind: "Google service account key", re: /"type"\s*:\s*"service_account"[\s\S]{0,400}"private_key"/g, severity: "critical" },
];

export function fingerprintSecret(secret: string): string {
  return `${secret.slice(0, 4)}…${createHash("sha256").update(secret).digest("hex").slice(0, 10)}`;
}

export function findSecrets(content: string): { kind: string; fingerprint: string; severity: "critical" | "high" }[] {
  const out: { kind: string; fingerprint: string; severity: "critical" | "high" }[] = [];
  const seen = new Set<string>();
  for (const p of SECRET_PATTERNS) {
    p.re.lastIndex = 0;
    for (const m of content.matchAll(p.re)) {
      const val = m[0];
      if (p.validate && !p.validate(val)) continue;
      const fp = fingerprintSecret(val);
      if (seen.has(fp)) continue;
      seen.add(fp);
      out.push({ kind: p.kind, fingerprint: fp, severity: p.severity });
    }
  }
  return out;
}

const LIB_PATTERNS: { name: string; ecosystem: "npm"; patterns: RegExp[] }[] = [
  { name: "jquery", ecosystem: "npm", patterns: [/(?:^|[/"'])jquery[.-]([1-9]\d*\.\d+\.\d+)(\.min)?\.js/i, /jquery@([1-9]\d*\.\d+\.\d+)/i, /jQuery v([1-9]\d*\.\d+\.\d+)/, /(?:^|[/"'])jquery\/([1-9]\d*\.\d+\.\d+)\//i] },
  { name: "bootstrap", ecosystem: "npm", patterns: [/bootstrap@(\d+\.\d+\.\d+)/i, /Bootstrap v(\d+\.\d+\.\d+)/, /bootstrap\/(\d+\.\d+\.\d+)\//i] },
  { name: "angular", ecosystem: "npm", patterns: [/AngularJS v(1\.\d+\.\d+)/, /angular\.js\/(1\.\d+\.\d+)\//i, /angular@(1\.\d+\.\d+)/] },
  { name: "lodash", ecosystem: "npm", patterns: [/lodash@(\d+\.\d+\.\d+)/i, /lodash\.js\/(\d+\.\d+\.\d+)\//i, /@license\s+Lodash\s+(?:lodash\.com\/license\s+\|\s+)?(\d+\.\d+\.\d+)/i, /var VERSION\s*=\s*'(4\.\d+\.\d+)'[\s\S]{0,200}lodash/] },
  { name: "moment", ecosystem: "npm", patterns: [/moment@(\d+\.\d+\.\d+)/i, /moment\.js\/(\d+\.\d+\.\d+)\//i, /version\s*:\s*(2\.\d+\.\d+)[\s\S]{0,40}moment/i] },
  { name: "vue", ecosystem: "npm", patterns: [/Vue\.js v(\d+\.\d+\.\d+)/, /vue@(\d+\.\d+\.\d+)/i] },
  { name: "handlebars", ecosystem: "npm", patterns: [/handlebars@(\d+\.\d+\.\d+)/i, /handlebars v(\d+\.\d+\.\d+)/i] },
  { name: "underscore", ecosystem: "npm", patterns: [/Underscore\.js (\d+\.\d+\.\d+)/, /underscore@(\d+\.\d+\.\d+)/i] },
  { name: "dompurify", ecosystem: "npm", patterns: [/DOMPurify (\d+\.\d+\.\d+)/, /dompurify@(\d+\.\d+\.\d+)/i] },
  { name: "axios", ecosystem: "npm", patterns: [/axios@(\d+\.\d+\.\d+)/i, /axios v(\d+\.\d+\.\d+)/i] },
  { name: "swiper", ecosystem: "npm", patterns: [/swiper@(\d+\.\d+\.\d+)/i] },
  // Next.js exposes its version on window.next; used to flag e.g. CVE-2025-29927 (middleware bypass via header).
  { name: "next", ecosystem: "npm", patterns: [/window\.next\s*=\s*\{\s*version\s*:\s*"(\d+\.\d+\.\d+)"/] },
];

export function detectLibraries(ctx: ScanContext): { name: string; version: string; source: string }[] {
  const found = new Map<string, { name: string; version: string; source: string }>();
  const sources = [
    ...ctx.pages.flatMap((p) => p.scripts.map((s) => ({ text: s.src ?? s.inline ?? "", url: s.src ?? p.finalUrl }))),
    ...ctx.pages.flatMap((p) => p.stylesheets.map((h) => ({ text: h, url: h }))),
    ...ctx.assets.filter((a) => a.kind === "js").map((a) => ({ text: a.content.slice(0, 4000), url: a.url })),
  ];
  for (const lib of LIB_PATTERNS) {
    for (const s of sources) {
      for (const re of lib.patterns) {
        const m = s.text.match(re);
        if (m && !found.has(lib.name)) found.set(lib.name, { name: lib.name, version: m[1], source: s.url });
      }
    }
  }
  return [...found.values()];
}

type OsvVuln = { id: string; summary?: string; severity?: string };
const osvCache = new Map<string, OsvVuln[]>();

// One retry, and successful answers cached, so a slow OSV response doesn't make the finding come and go between scans.
async function osvQuery(name: string, version: string): Promise<OsvVuln[]> {
  const key = `${name}@${version}`;
  const hit = osvCache.get(key);
  if (hit) return hit;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await osvQueryOnce(name, version);
    if (r) {
      if (osvCache.size > 500) osvCache.clear();
      osvCache.set(key, r);
      return r;
    }
  }
  return [];
}

async function osvQueryOnce(name: string, version: string): Promise<OsvVuln[] | null> {
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 6000);
    const res = await fetch("https://api.osv.dev/v1/query", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ package: { name, ecosystem: "npm" }, version }),
      signal: controller.signal,
    });
    clearTimeout(t);
    if (!res.ok) return null;
    const json = (await res.json()) as { vulns?: { id: string; summary?: string; database_specific?: { severity?: string }; aliases?: string[] }[] };
    return (json.vulns ?? []).map((v) => ({ id: v.aliases?.find((a) => a.startsWith("CVE-")) ?? v.id, summary: v.summary, severity: v.database_specific?.severity }));
  } catch {
    return null;
  }
}

const SESSION_COOKIE = /(sess|sid\b|auth|token|jwt|connect\.sid|phpsessid|laravel_session|remember|_session)/i;

export const securityDetectors: Record<string, Detector> = {
  "security.tls": (ctx, rule) => {
    if (ctx.isLocal || !ctx.tls?.checked) return [];
    const t = ctx.tls;
    if (!t.authorized) return [finding(rule, [{ detail: `Certificate problem: ${t.error ?? "not trusted"}` }], { confidence: 0.95 })];
    if (t.daysLeft !== undefined && t.daysLeft <= 0) return [finding(rule, [{ detail: `Certificate expired on ${t.validTo?.slice(0, 10)}` }])];
    if (t.daysLeft !== undefined && t.daysLeft < 14) return [finding(rule, [{ detail: `Certificate expires in ${t.daysLeft} days (${t.validTo?.slice(0, 10)})` }], { severity: "high" })];
    if (t.protocol && /TLSv1(\.0|\.1)?$/.test(t.protocol)) return [finding(rule, [{ detail: `Outdated protocol negotiated: ${t.protocol}` }], { severity: "medium" })];
    return [];
  },

  "security.http": (ctx, rule) => {
    if (ctx.isLocal) return [];
    const ev: Evidence[] = [];
    if (ctx.httpRedirect.checked && ctx.httpRedirect.servesHttp && !ctx.httpRedirect.redirectsToHttps) ev.push({ url: `http://${ctx.hostname}/`, detail: "http:// version serves content instead of redirecting to https://" });
    if (ctx.target.protocol === "http:" && ctx.home.finalUrl.startsWith("http:")) ev.push({ url: ctx.home.finalUrl, detail: "Site loads over plain HTTP" });
    for (const p of ctx.pages) {
      if (p.finalUrl.startsWith("http:") && p.forms.length) ev.push({ url: p.finalUrl, detail: "Page with a form served over HTTP" });
      for (const f of p.forms) if (f.action.startsWith("http:")) ev.push({ url: p.finalUrl, detail: `Form posts to insecure ${f.action.slice(0, 80)}` });
    }
    return ev.length ? [finding(rule, ev, { confidence: 0.9 })] : [];
  },

  "security.mixed_content": (ctx, rule) => {
    const ev: Evidence[] = [];
    for (const p of ctx.pages) {
      if (!p.finalUrl.startsWith("https:")) continue;
      const insecure = [
        ...p.scripts.map((s) => s.src).filter((s): s is string => !!s && s.startsWith("http:")),
        ...p.stylesheets.filter((s) => s.startsWith("http:")),
        ...p.iframes.filter((s) => s.startsWith("http:")),
        ...p.images.map((i) => i.src).filter((s) => s.startsWith("http:")),
      ];
      for (const u of insecure.slice(0, 3)) ev.push({ url: p.finalUrl, detail: u.slice(0, 120) });
    }
    if (!ev.length) return [];
    const active = ev.some((e) => /\.js|\.css|iframe/i.test(e.detail ?? ""));
    return [finding(rule, ev.slice(0, 6), { severity: active ? "medium" : "low", confidence: 0.85 })];
  },

  "security.frontend_secrets": (ctx, rule) => {
    const ev: Evidence[] = [];
    let worst: "critical" | "high" = "high";
    const sources = [
      ...ctx.pages.map((p) => ({ url: p.finalUrl, content: p.html })),
      ...ctx.assets.filter((a) => a.kind === "js" || a.kind === "map").map((a) => ({ url: a.url, content: a.content })),
    ];
    for (const s of sources) {
      for (const hit of findSecrets(s.content)) {
        if (hit.severity === "critical") worst = "critical";
        ev.push({ url: s.url, detail: `${hit.kind} (fingerprint ${hit.fingerprint})` });
      }
    }
    return ev.length ? [finding(rule, ev, { severity: worst, confidence: 0.9 })] : [];
  },

  "security.exposed_files": async (ctx, rule) => {
    // Only files that the site itself references. We never guess paths.
    const re = /["'(\s=]((?:https?:\/\/[^"'\s)]+)?\/[^"'\s)<>]*?(?:\.env(?:\.[a-z]+)?|\.git\/(?:config|HEAD)|\.sql|\.sqlite3?|\.bak|\.backup|\.dump|\.old|wp-config\.php\.(?:bak|old|txt)|backup\.(?:zip|tar\.gz|tgz)|\.DS_Store|phpinfo\.php))["'\s)]/gi;
    const refs = new Set<string>();
    for (const p of ctx.pages) {
      for (const m of p.html.matchAll(re)) {
        try {
          const u = new URL(m[1], p.finalUrl).toString();
          if (sameSite(u, ctx.origin)) refs.add(u);
        } catch {
          /* ignore */
        }
      }
    }
    const ev: Evidence[] = [];
    for (const u of [...refs].slice(0, 5)) {
      const res = await ctx.http.get(u, { maxBytes: 65_536, accept: "*/*" });
      if (!res || res.status !== 200) continue;
      const looksReal =
        (/\.env/i.test(u) && /^[A-Z_][A-Z0-9_]*\s*=/m.test(res.body)) ||
        (/\.git\//i.test(u) && /\[core\]|ref: refs\//.test(res.body)) ||
        (/\.sql|\.dump/i.test(u) && /(CREATE TABLE|INSERT INTO)/i.test(res.body)) ||
        (/phpinfo/i.test(u) && /PHP Version/i.test(res.body)) ||
        (/\.(zip|tar\.gz|tgz|bak|backup|old|sqlite3?)$/i.test(u) && !/text\/html/i.test(res.contentType));
      if (looksReal) ev.push({ url: u, detail: "File is publicly downloadable (contents not stored)" });
    }
    return ev.length ? [finding(rule, ev, { confidence: 0.9 })] : [];
  },

  "security.source_maps": (ctx, rule) => {
    const maps = ctx.assets.filter((a) => a.kind === "map" && a.status === 200);
    if (!maps.length) return [];
    const secretHits = maps.flatMap((m) => findSecrets(m.content).map((h) => ({ url: m.url, detail: `${h.kind} in source map (fingerprint ${h.fingerprint})` })));
    return [
      finding(rule, [...secretHits, ...maps.slice(0, 4).map((m) => ({ url: m.url, detail: "Source map is publicly readable" }))], {
        severity: secretHits.length ? "high" : "low",
        confidence: 0.9,
      }),
    ];
  },

  "security.public_buckets": (ctx, rule) => {
    const re = /https?:\/\/(?:[a-z0-9.-]+\.s3[.-](?:[a-z0-9-]+\.)?amazonaws\.com|s3[.-](?:[a-z0-9-]+\.)?amazonaws\.com\/[a-z0-9.-]+|storage\.googleapis\.com\/[a-z0-9._-]+|[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/[a-z0-9._-]+|firebasestorage\.googleapis\.com\/v0\/b\/[a-z0-9.-]+|pub-[a-f0-9]+\.r2\.dev)/gi;
    const found = new Set<string>();
    for (const s of [...ctx.pages.map((p) => p.html), ...ctx.assets.filter((a) => a.kind === "js").map((a) => a.content)]) {
      for (const m of s.matchAll(re)) found.add(m[0].replace(/\/+$/, ""));
    }
    if (!found.size) return [];
    return [finding(rule, [...found].slice(0, 5).map((u) => ({ detail: u })), { confidence: 0.45, note: "We only saw the bucket address; we didn't test whether it lets anyone list or read files. Most referenced buckets are fine." })];
  },

  "security.firebase_config": (ctx, rule) => {
    const re = /apiKey["']?\s*:\s*["']AIza[0-9A-Za-z_-]{35}["'][\s\S]{0,400}(authDomain|projectId)/;
    const src = [...ctx.pages.map((p) => ({ url: p.finalUrl, c: p.html })), ...ctx.assets.filter((a) => a.kind === "js").map((a) => ({ url: a.url, c: a.content }))].find((s) => re.test(s.c));
    if (!src) return [];
    const project = src.c.match(/projectId["']?\s*:\s*["']([a-z0-9-]+)["']/)?.[1];
    return [
      finding(rule, [{ url: src.url, detail: `Firebase project${project ? ` "${project}"` : ""} config in front-end code` }], {
        severity: "low",
        confidence: 0.5,
        note: "Firebase web config is meant to be public. It's only a problem if the project's database or storage rules allow open access, which we can't see from outside.",
      }),
    ];
  },

  "security.vulnerable_libs": async (ctx, rule) => {
    const libs = detectLibraries(ctx);
    ctx.technologies.push(...libs.map((l) => ({ name: l.name, version: l.version })));
    const ev: Evidence[] = [];
    let high = false;
    for (const lib of libs.slice(0, 8)) {
      const vulns = await osvQuery(lib.name, lib.version);
      if (!vulns.length) continue;
      if (vulns.some((v) => /high|critical/i.test(v.severity ?? ""))) high = true;
      ev.push({ url: lib.source, detail: `${lib.name} ${lib.version}: ${vulns.length} known issue(s), e.g. ${vulns.slice(0, 3).map((v) => v.id).join(", ")}` });
    }
    return ev.length
      ? [
          finding(rule, ev, {
            severity: high ? "high" : "medium",
            confidence: 0.85,
            note: "Matched from the version number to public advisories. A site can still be safe if it doesn't use the affected function or has patched it, which we can't see from outside; updating removes the doubt.",
          }),
        ]
      : [];
  },

  "security.version_disclosure": (ctx, rule) => {
    const ev: Evidence[] = [];
    const server = ctx.home.headers["server"];
    const powered = ctx.home.headers["x-powered-by"];
    const gen = ctx.home.meta["generator"];
    if (server && /\d+\.\d+/.test(server)) ev.push({ detail: `Server: ${server}` });
    if (powered && /\d/.test(powered)) ev.push({ detail: `X-Powered-By: ${powered}` });
    if (gen && /\d+\.\d+/.test(gen)) ev.push({ detail: `Generator: ${gen}` });
    if (gen) ctx.technologies.push({ name: gen.split(/\s+/)[0], version: gen.match(/\d+(\.\d+)+/)?.[0] });
    return ev.length ? [finding(rule, ev, { confidence: 0.9 })] : [];
  },

  "security.security_txt": (ctx, rule) => {
    if (!ctx.securityTxt.checked || ctx.securityTxt.found) return [];
    if (hasLinkOrPage(ctx, "security") && /(report (a )?vulnerabilit|responsible disclosure|bug bounty|security@)/i.test(ctx.allText)) return [];
    return [finding(rule, [{ url: `${ctx.origin}/.well-known/security.txt`, detail: "No security.txt found" }], { confidence: 0.9 })];
  },

  "dns.spf": (ctx, rule) => {
    const d = ctx.emailDns;
    if (!d?.checked || ctx.isLocal || d.spfUnknown) return [];
    if (d.spf) {
      if (/\+all\b/.test(d.spf)) return [finding(rule, [{ detail: `SPF allows any sender: ${d.spf}` }], { severity: "high" })];
      return [];
    }
    return [finding(rule, [{ detail: `No SPF record on ${ctx.domain}${d.hasMx ? " (domain receives email)" : ""}` }], { severity: d.hasMx ? "medium" : "low", confidence: 0.9 })];
  },

  "dns.dmarc": (ctx, rule) => {
    const d = ctx.emailDns;
    if (!d?.checked || ctx.isLocal || d.dmarcUnknown) return [];
    if (!d.dmarc) return [finding(rule, [{ detail: `No DMARC record at _dmarc.${ctx.domain}` }], { severity: d.hasMx ? "medium" : "low", confidence: 0.9 })];
    if (d.dmarcPolicy === "none") return [finding(rule, [{ detail: `DMARC policy is p=none (monitoring only)` }], { severity: "low", confidence: 0.9 })];
    return [];
  },

  "dns.dkim": (ctx, rule) => {
    const d = ctx.emailDns;
    if (!d?.checked || ctx.isLocal || !d.hasMx) return [];
    if (d.dkimSelectors.length) return [];
    return [finding(rule, [{ detail: "No DKIM record on common selectors (your provider may use a custom one)" }], { confidence: 0.4 })];
  },

  "security.cookie_flags": (ctx, rule) => {
    const ev: Evidence[] = [];
    const seen = new Set<string>();
    for (const p of ctx.pages) {
      for (const sc of p.setCookies) {
        const name = sc.split("=")[0].trim();
        if (seen.has(name) || !SESSION_COOKIE.test(name)) continue;
        seen.add(name);
        const missing: string[] = [];
        if (!/;\s*secure/i.test(sc) && p.finalUrl.startsWith("https:")) missing.push("Secure");
        if (!/;\s*httponly/i.test(sc)) missing.push("HttpOnly");
        if (!/;\s*samesite=/i.test(sc)) missing.push("SameSite");
        if (missing.length) ev.push({ detail: `${name}: missing ${missing.join(", ")}` });
      }
    }
    return ev.length ? [finding(rule, ev, { confidence: 0.8 })] : [];
  },

  "security.debug_exposed": (ctx, rule) => {
    const patterns: [RegExp, string][] = [
      [/Traceback \(most recent call last\)/, "Python traceback"],
      [/Whoops! There was an error|Ignition\b.*Laravel/i, "Laravel debug page"],
      [/<title>[^<]*(Exception|Server Error|Application Error|Internal Error|Unhandled)[^<]*<\/title>[\s\S]{0,4000}(Stack trace|at [\w$.]+ \()/i, "Error page with stack trace"],
      [/Fatal error:.{0,200} on line \d+/i, "PHP fatal error"],
      [/Warning: .{0,200} in \/[^ ]+ on line \d+/i, "PHP warning with file path"],
      [/DisallowedHost at|You're seeing this error because you have <code>DEBUG = True<\/code>/i, "Django debug page"],
      [/<title>phpinfo\(\)<\/title>/i, "phpinfo() output"],
      [/at [\w$.<>]+ \((?:\/var|\/home|\/usr|\/app|\/opt|[A-Z]:\\)[^)]+:\d+:\d+\)/, "Node.js stack trace with server paths"],
    ];
    const ev: Evidence[] = [];
    for (const p of ctx.pages) {
      // Code samples on docs and product pages (an error-monitoring tool's demo trace) aren't leaks.
      const html = p.html.replace(/<(pre|code|script|style|textarea)\b[\s\S]*?<\/\1>/gi, " ");
      for (const [re, label] of patterns) if (re.test(html)) ev.push({ url: p.finalUrl, detail: label });
      if (p.status >= 400 && /<title>[^<]*\bError\b[^<]*<\/title>[\s\S]{0,4000}(Stack trace|at [\w$.]+ \()/i.test(html) && !ev.some((e) => e.url === p.finalUrl)) {
        ev.push({ url: p.finalUrl, detail: "Error page with stack trace" });
      }
    }
    return ev.length ? [finding(rule, ev, { confidence: 0.85 })] : [];
  },
};
