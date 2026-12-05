import { createHash } from "node:crypto";
import type { ConsentStateResult, ObservedBehaviour } from "../types";
import type { BrowserHomeResult } from "./browser";
import type { PageSnapshot } from "./page";

const hash = (s: string, n = 16) => createHash("sha256").update(s).digest("hex").slice(0, n);

/** `_ga_4F2XK9` → `_ga_*`: random suffixes shouldn't look like new cookies on every scan. */
export function normaliseCookieName(name: string): string {
  return name.replace(/([_-])[A-Za-z0-9]*\d[A-Za-z0-9]*$/, "$1*").replace(/[0-9a-f]{8,}/gi, "*");
}

export function policySentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 25);
}

function hostOf(u: string): string | null {
  try {
    return new URL(u).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** Fingerprint of what the site did and said, so ChangeWatch can compare scans. */
export function observedBehaviour(
  pages: PageSnapshot[],
  browser: BrowserHomeResult | null,
  policies: Record<string, { url: string; text: string } | undefined>,
  siteHost: string,
  consent: ConsentStateResult[],
): ObservedBehaviour {
  const site = siteHost.replace(/^www\./, "");
  const third = (h: string | null): h is string => !!h && h !== site && !h.endsWith(`.${site}`);
  const scripts = new Set<string>();
  for (const p of pages) for (const s of p.scripts) if (s.src && third(hostOf(s.src))) scripts.add(hostOf(s.src)!);
  for (const r of browser?.requests ?? []) if (r.type === "script" && third(hostOf(r.url))) scripts.add(hostOf(r.url)!);
  const cookies = new Map<string, ObservedBehaviour["cookies"][number]>();
  for (const c of browser?.cookies ?? []) {
    const name = normaliseCookieName(c.name);
    const domain = c.domain.replace(/^\./, "");
    cookies.set(`${name}|${domain}`, { name, domain, firstParty: c.firstParty });
  }
  return {
    thirdPartyScripts: [...scripts].sort().slice(0, 120),
    cookies: [...cookies.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 120),
    policies: Object.entries(policies)
      .filter((e): e is [string, { url: string; text: string }] => !!e[1])
      .map(([kind, d]) => {
        const sentences = policySentences(d.text);
        return { kind, url: d.url, hash: hash(sentences.join("\n")), sentences: [...new Set(sentences.map((s) => hash(s, 10)))].slice(0, 600) };
      }),
    consent: consent.length ? consent : undefined,
  };
}
