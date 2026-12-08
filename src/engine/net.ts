import dns from "node:dns";
import net from "node:net";
import { Agent, fetch as undiciFetch, type Dispatcher } from "undici";

/**
 * Passive, polite HTTP for the scanner.
 *
 * - Identifies itself with a clear user agent linking to the scanning policy.
 * - GET/HEAD only. Never submits forms, never sends credentials or cookies.
 * - Blocks private, loopback and link-local addresses at connect time (SSRF and
 *   DNS-rebinding safe), unless explicitly allowed for a local self-scan.
 * - Enforces per-host spacing, timeouts and response size caps.
 */

/**
 * Where a site owner who sees the bot in their logs can read what it does. Services that run the engine should
 * point this at their own scanning policy with `LOOKSCLEAR_BOT_INFO_URL`, so owners contact the right operator.
 */
export const BOT_INFO_URL = botInfoUrl(process.env.LOOKSCLEAR_BOT_INFO_URL);
export const USER_AGENT = `Mozilla/5.0 (compatible; LooksClearBot/1.0; +${BOT_INFO_URL})`;
/** Same bot identity with phone tokens, for sites that serve a different page to mobiles. */
export const MOBILE_USER_AGENT = `Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari/604.1 (compatible; LooksClearBot/1.0; +${BOT_INFO_URL})`;

function botInfoUrl(configured: string | undefined): string {
  const fallback = "https://github.com/Steamer1275/looksclear-engine/blob/main/SECURITY.md";
  if (!configured) return fallback;
  try {
    const url = new URL(configured);
    // Only an absolute http(s) URL with no whitespace can go safely inside a request header.
    return (url.protocol === "https:" || url.protocol === "http:") && !/\s/.test(configured) ? url.href : fallback;
  } catch {
    return fallback;
  }
}
export const ROBOTS_TOKEN = "looksclearbot";

const DEFAULT_TIMEOUT_MS = 12_000;
const DEFAULT_MAX_BYTES = 3_000_000;
const GUARDED_REDIRECT_LIMIT = 5;

export class BlockedTargetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlockedTargetError";
  }
}

export class ScanTimeoutError extends Error {
  constructor(message = "The scan exceeded its time limit.") {
    super(message);
    this.name = "ScanTimeoutError";
  }
}

export class InvalidUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidUrlError";
  }
}

export function isPrivateAddress(ip: string): boolean {
  const address = ip.replace(/^\[|\]$/g, "");
  if (net.isIPv4(address)) {
    const [a, b, c, d] = address.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) || // CGNAT
      (a === 169 && b === 254) || // link-local / cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) || // IETF protocol assignments (192.0.0.0/24), TEST-NET-1 (192.0.2.0/24)
      (a === 198 && (b === 18 || b === 19)) || // benchmarking
      (a === 198 && b === 51 && c === 100) || // TEST-NET-2
      (a === 203 && b === 0 && c === 113) || // TEST-NET-3
      (a === 168 && b === 63 && c === 129 && d === 16) || // Azure platform endpoint (WireServer)
      a >= 224 // multicast, reserved and broadcast
    );
  }
  if (!net.isIPv6(address)) {
    if (!/^[0-9a-fx.]+$/i.test(address)) return false;
    try {
      const canonical = new URL(`http://${address}`).hostname;
      return net.isIPv4(canonical) ? isPrivateAddress(canonical) : false;
    } catch {
      return false;
    }
  }

  let input = address.toLowerCase().split("%")[0];
  const dotted = input.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) {
    if (!net.isIPv4(dotted[1])) return false;
    const [a, b, c, d] = dotted[1].split(".").map(Number);
    input = `${input.slice(0, -dotted[1].length)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const sections = input.split("::");
  if (sections.length > 2) return false;
  const parseSide = (side: string) => (side ? side.split(":").map((part) => (/^[0-9a-f]{1,4}$/.test(part) ? Number.parseInt(part, 16) : Number.NaN)) : []);
  const left = parseSide(sections[0]);
  const right = parseSide(sections[1] ?? "");
  if ([...left, ...right].some(Number.isNaN)) return false;
  const missing = 8 - left.length - right.length;
  if ((sections.length === 1 && missing !== 0) || (sections.length === 2 && missing < 1)) return false;
  const parts = [...left, ...Array.from({ length: missing }, () => 0), ...right];
  if (parts.length !== 8) return false;
  const v4IsPrivate = (high: number, low: number) => isPrivateAddress(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
  const first = parts[0];
  const allZeroPrefix = parts.slice(0, 6).every((part) => part === 0);
  if (parts.every((part) => part === 0)) return true;
  if (parts.slice(0, 7).every((part) => part === 0) && parts[7] === 1) return true;

  if (allZeroPrefix) return v4IsPrivate(parts[6], parts[7]); // IPv4-compatible ::/96
  if (parts.slice(0, 5).every((part) => part === 0) && parts[5] === 0xffff) return v4IsPrivate(parts[6], parts[7]); // IPv4-mapped
  if (parts[0] === 0x0064 && parts[1] === 0xff9b && parts.slice(2, 6).every((part) => part === 0)) return v4IsPrivate(parts[6], parts[7]); // NAT64
  if (parts[0] === 0x0064 && parts[1] === 0xff9b && parts[2] === 0x0001) return true; // Local-use NAT64 (64:ff9b:1::/48)
  if (first === 0x2002) return v4IsPrivate(parts[1], parts[2]); // 6to4
  if (first === 0x2001 && parts[1] === 0) return true; // Teredo
  if (first === 0x2001 && parts[1] === 0x0db8) return true; // Documentation
  if ((first & 0xfe00) === 0xfc00) return true; // ULA
  if ((first & 0xffc0) === 0xfe80) return true; // Link-local
  if ((first & 0xffc0) === 0xfec0) return true; // Site-local
  return (first & 0xff00) === 0xff00; // Multicast
}

export function isLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h.endsWith(".localhost") || h.endsWith(".test") || isPrivateAddress(h);
}

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void;

export function guardedLookup(allowPrivate: boolean, resolve: (hostname: string) => Promise<dns.LookupAddress[]> = (hostname) => dns.promises.lookup(hostname, { all: true })) {
  return (hostname: string, options: dns.LookupOptions, cb: LookupCb) => {
    resolve(hostname).then((list) => {
      if (list.length === 0) {
        const err = new Error(`No addresses found for ${hostname}`) as NodeJS.ErrnoException;
        err.code = "ENOTFOUND";
        cb(err, "");
        return;
      }
      if (!allowPrivate) {
        const bad = list.find((a) => isPrivateAddress(a.address));
        if (bad) {
          cb(new BlockedTargetError(`Refusing to connect to private address for ${hostname}`) as NodeJS.ErrnoException, "");
          return;
        }
      }
      if (options.all) {
        cb(null, list);
        return;
      }
      const first = list[0];
      cb(null, first.address, first.family);
    }, (err: NodeJS.ErrnoException) => {
      cb(err, "");
    });
  };
}

const agents = new Map<boolean, Dispatcher>();
function agentFor(allowPrivate: boolean): Dispatcher {
  let a = agents.get(allowPrivate);
  if (!a) {
    a = new Agent({
      connect: { lookup: guardedLookup(allowPrivate) as never, timeout: 8_000 },
      headersTimeout: DEFAULT_TIMEOUT_MS,
      bodyTimeout: DEFAULT_TIMEOUT_MS,
    });
    agents.set(allowPrivate, a);
  }
  return a;
}

export async function guardedFetch(
  url: string,
  allowPrivate: boolean,
  headers: Record<string, string> = {},
  maxBytes = 500_000,
  fetcher: typeof undiciFetch = undiciFetch,
): Promise<{ status: number; body: string }> {
  let current = url;
  for (let hop = 0; hop <= GUARDED_REDIRECT_LIMIT; hop++) {
    const target = new URL(current);
    if (target.protocol !== "http:" && target.protocol !== "https:") throw new BlockedTargetError("Refusing non-HTTP target");
    if (!allowPrivate && isLocalHostname(target.hostname)) throw new BlockedTargetError(`Blocked local target ${target.hostname}`);
    const response = await fetcher(current, {
      method: "GET",
      redirect: "manual",
      dispatcher: agentFor(allowPrivate),
      headers,
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      if (hop === GUARDED_REDIRECT_LIMIT) throw new Error("Too many redirects");
      current = new URL(location, current).toString();
      continue;
    }
    let body = "";
    if (response.body) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxBytes) {
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
      body = Buffer.concat(chunks).toString("utf8");
    }
    return { status: response.status, body };
  }
  throw new Error("Too many redirects");
}

export interface FetchResult {
  url: string;
  finalUrl: string;
  status: number;
  headers: Record<string, string>;
  setCookies: string[];
  body: string;
  bytes: number;
  truncated: boolean;
  ttfbMs: number;
  redirects: string[];
  contentType: string;
}

/** Per-host politeness: minimum spacing between requests. */
class HostThrottle {
  private next = new Map<string, number>();
  constructor(private spacingMs: number) {}
  setSpacing(ms: number) {
    this.spacingMs = ms;
  }
  async wait(host: string, signal?: AbortSignal) {
    const now = Date.now();
    const at = Math.max(now, this.next.get(host) ?? 0);
    this.next.set(host, at + this.spacingMs);
    if (at <= now) return;
    if (signal?.aborted) throw new ScanTimeoutError();
    await new Promise<void>((resolve, reject) => {
      const finish = () => {
        signal?.removeEventListener("abort", abort);
        resolve();
      };
      const timer = setTimeout(finish, at - now);
      const abort = () => {
        clearTimeout(timer);
        reject(new ScanTimeoutError());
      };
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) abort();
    });
  }
}

export interface HttpClientOptions {
  allowPrivate?: boolean;
  spacingMs?: number;
  maxRequests?: number;
  signal?: AbortSignal;
  onRequest?: () => void;
}

export class HttpClient {
  private throttle: HostThrottle;
  private count = 0;
  private cache = new Map<string, Promise<FetchResult | null>>();
  readonly allowPrivate: boolean;
  readonly maxRequests: number;
  private readonly signal?: AbortSignal;
  private readonly onRequest?: () => void;

  constructor(opts: HttpClientOptions = {}) {
    this.allowPrivate = !!opts.allowPrivate;
    this.throttle = new HostThrottle(opts.spacingMs ?? 350);
    this.maxRequests = opts.maxRequests ?? 60;
    this.signal = opts.signal;
    this.onRequest = opts.onRequest;
  }

  private throwIfAborted() {
    if (this.signal?.aborted) throw new ScanTimeoutError();
  }

  setCrawlDelay(seconds: number) {
    // Honour robots.txt Crawl-delay up to 5s so a scan can't take forever.
    this.throttle.setSpacing(Math.min(Math.max(seconds * 1000, 350), 5000));
  }

  get requestCount() {
    return this.count;
  }

  /** GET a URL (cached per scan). Returns null on network failure or budget exhaustion. */
  get(url: string, opts: { maxBytes?: number; accept?: string; method?: "GET" | "HEAD"; followRedirects?: boolean; userAgent?: string } = {}): Promise<FetchResult | null> {
    this.throwIfAborted();
    const key = `${opts.method ?? "GET"} ${opts.userAgent ?? ""} ${url}`;
    let p = this.cache.get(key);
    if (!p) {
      // One retry after a network-level failure (reset, DNS blip, timeout); HTTP errors are returned as-is.
      p = this.doGet(url, opts)
        .catch(async (err) => {
          if (err instanceof BlockedTargetError || err instanceof ScanTimeoutError) throw err;
          this.throwIfAborted();
          await new Promise((r) => setTimeout(r, 1_500));
          this.throwIfAborted();
          return this.doGet(url, opts);
        })
        .catch((err) => {
          if (err instanceof BlockedTargetError || err instanceof ScanTimeoutError) throw err;
          this.throwIfAborted();
          return null;
        });
      this.cache.set(key, p);
    }
    return p;
  }

  /** Time to first byte of a fresh (uncached) request, or null on failure. */
  async timeToFirstByte(url: string): Promise<number | null> {
    const r = await this.doGet(url, { maxBytes: 1, followRedirects: false }).catch((err) => {
      if (err instanceof BlockedTargetError || err instanceof ScanTimeoutError) throw err;
      this.throwIfAborted();
      return null;
    });
    return r ? r.ttfbMs : null;
  }

  private async doGet(
    url: string,
    opts: { maxBytes?: number; accept?: string; method?: "GET" | "HEAD"; followRedirects?: boolean; userAgent?: string },
  ): Promise<FetchResult | null> {
    const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
    const redirects: string[] = [];
    let current = url;
    const started = Date.now();
    for (let hop = 0; hop < 6; hop++) {
      this.throwIfAborted();
      if (this.count >= this.maxRequests) return null;
      const u = new URL(current);
      if (u.protocol !== "http:" && u.protocol !== "https:") return null;
      if (!this.allowPrivate && isLocalHostname(u.hostname)) throw new BlockedTargetError(`Blocked local target ${u.hostname}`);
      await this.throttle.wait(u.host, this.signal);
      this.throwIfAborted();
      this.count++;
      this.onRequest?.();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
      const abortForScan = () => controller.abort();
      this.signal?.addEventListener("abort", abortForScan, { once: true });
      if (this.signal?.aborted) abortForScan();
      try {
        const res = await undiciFetch(current, {
          method: opts.method ?? "GET",
          redirect: "manual",
          signal: controller.signal,
          dispatcher: agentFor(this.allowPrivate),
          headers: {
            "user-agent": opts.userAgent ?? USER_AGENT,
            accept: opts.accept ?? "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "accept-language": "en-GB,en;q=0.9",
          },
        });
        const ttfbMs = Date.now() - started;
        if (res.status >= 300 && res.status < 400 && res.headers.get("location") && opts.followRedirects !== false) {
          redirects.push(current);
          current = new URL(res.headers.get("location")!, current).toString();
          await res.body?.cancel();
          continue;
        }
        const headers: Record<string, string> = {};
        res.headers.forEach((v, k) => {
          headers[k.toLowerCase()] = v;
        });
        const setCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
        let body = "";
        let bytes = 0;
        let truncated = false;
        if (opts.method !== "HEAD" && res.body) {
          const reader = res.body.getReader();
          const chunks: Uint8Array[] = [];
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            bytes += value.byteLength;
            if (bytes > maxBytes) {
              truncated = true;
              await reader.cancel();
              break;
            }
            chunks.push(value);
          }
          body = Buffer.concat(chunks).toString("utf8");
        }
        return {
          url,
          finalUrl: current,
          status: res.status,
          headers,
          setCookies,
          body,
          bytes,
          truncated,
          ttfbMs,
          redirects,
          contentType: headers["content-type"] ?? "",
        };
      } finally {
        clearTimeout(timer);
        this.signal?.removeEventListener("abort", abortForScan);
      }
    }
    return null;
  }
}

/** Normalise user input to an https origin URL. Throws on obviously invalid input. */
export function normaliseTarget(input: string): URL {
  let raw = input.trim();
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") throw new InvalidUrlError("Only http and https URLs can be scanned");
    if (u.username || u.password) throw new InvalidUrlError("URLs with credentials can't be scanned");
    if (!u.hostname.includes(".") && !isLocalHostname(u.hostname)) throw new InvalidUrlError("Enter a full domain, like example.com");
    u.hash = "";
    return u;
  } catch (error) {
    if (error instanceof InvalidUrlError) throw error;
    throw new InvalidUrlError(error instanceof Error ? error.message : "Invalid URL");
  }
}

export function registrableDomain(hostname: string): string {
  const h = hostname.toLowerCase().replace(/^www\./, "");
  const parts = h.split(".");
  if (parts.length <= 2) return h;
  const twoLevel = /^(co|com|org|net|ac|gov|ltd|plc|me)\.[a-z]{2}$/;
  const last2 = parts.slice(-2).join(".");
  if (twoLevel.test(last2)) return parts.slice(-3).join(".");
  return last2;
}

export function sameSite(a: string, b: string): boolean {
  try {
    return registrableDomain(new URL(a).hostname) === registrableDomain(new URL(b).hostname);
  } catch {
    return false;
  }
}
