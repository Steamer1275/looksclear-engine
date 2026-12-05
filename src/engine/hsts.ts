import preloadData from "../data/hsts-preload.json";
import { USER_AGENT } from "./net";

/**
 * HSTS preload status. Chromium's hand-maintained entries (Google, custom, whole TLDs) are bundled
 * in packages/engine/src/data/hsts-preload.json (refresh with scripts/sync-hsts-preload.ts); bulk entries
 * are looked up on hstspreload.org. `undefined` means we couldn't tell.
 */
let bundled: { sub: Set<string>; exact: Set<string> } | null = null;
function list() {
  if (!bundled) {
    const raw = preloadData as { includeSubdomains: string[]; exact: string[] };
    bundled = { sub: new Set(raw.includeSubdomains), exact: new Set(raw.exact) };
  }
  return bundled;
}

export function bundledPreload(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  const { sub, exact } = list();
  if (exact.has(h) || sub.has(h)) return true;
  const parts = h.split(".");
  for (let i = 1; i < parts.length; i++) if (sub.has(parts.slice(i).join("."))) return true;
  return false;
}

const cache = new Map<string, Promise<boolean | undefined>>();

async function lookup(name: string): Promise<boolean | undefined> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4_000);
  try {
    const res = await fetch(`https://hstspreload.org/api/v2/status?domain=${encodeURIComponent(name)}`, { signal: ctrl.signal, headers: { "user-agent": USER_AGENT } });
    if (!res.ok) return undefined;
    const body = (await res.json()) as { status?: string; preloadedDomain?: string };
    return body.status === "preloaded";
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** True if `host` (or a parent preloaded with subdomains) is on the preload list. */
export async function hstsPreloaded(host: string, registrable: string): Promise<boolean | undefined> {
  if (bundledPreload(host)) return true;
  const names = [...new Set([host, registrable])];
  const results = await Promise.all(
    names.map((n) => {
      let p = cache.get(n);
      if (!p) {
        p = lookup(n);
        cache.set(n, p);
      }
      return p;
    }),
  );
  if (results.some((r) => r === true)) return true;
  return results.every((r) => r === false) ? false : undefined;
}
