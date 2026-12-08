import dns from "node:dns/promises";
import tls from "node:tls";
import { isPrivateAddress } from "./net";

export interface TlsInfo {
  checked: boolean;
  valid: boolean;
  authorized: boolean;
  error?: string;
  validTo?: string;
  daysLeft?: number;
  issuer?: string;
  protocol?: string;
}

/** Read the certificate the server presents. A normal TLS handshake, nothing more. */
export async function inspectTls(hostname: string, allowPrivate: boolean): Promise<TlsInfo> {
  const first = await inspectTlsOnce(hostname, allowPrivate);
  // No certificate came back at all (reset, timeout): retry once before reporting an SSL problem.
  if (!first.checked || first.authorized || first.validTo) return first;
  await new Promise((r) => setTimeout(r, 1_500));
  return inspectTlsOnce(hostname, allowPrivate);
}

async function inspectTlsOnce(hostname: string, allowPrivate: boolean): Promise<TlsInfo> {
  let address: string;
  try {
    const addrs = await dns.lookup(hostname, { all: true });
    if (!allowPrivate && addrs.some((a) => isPrivateAddress(a.address))) return { checked: false, valid: false, authorized: false, error: "private address" };
    if (!addrs.length) return { checked: false, valid: false, authorized: false, error: "no address found" };
    address = addrs[0].address;
  } catch (e) {
    return { checked: true, valid: false, authorized: false, error: (e as Error).message };
  }
  return new Promise((resolve) => {
    // Certificate validation is not skipped here, only deferred. This check exists to report
    // expired, self-signed and mismatched certificates, and a handshake that rejected them would
    // end before the certificate could be read. The verdict comes from socket.authorized and
    // socket.authorizationError below. No application data is ever written on this socket: it is
    // closed as soon as the certificate has been read. The address was resolved and checked
    // against private ranges above, and the connection goes to that address, not the hostname.
    const socket = tls.connect({ host: address, port: 443, servername: hostname, rejectUnauthorized: false, timeout: 8000 }, () => {
      // This runs inside a socket event, where an exception would crash the whole process, so
      // anything unexpected in the certificate becomes a failed check instead.
      try {
        const cert = socket.getPeerCertificate();
        const parsed = cert?.valid_to ? new Date(cert.valid_to) : undefined;
        // A malformed notAfter field gives an Invalid Date: treat the expiry as unknown.
        const validTo = parsed && !Number.isNaN(parsed.getTime()) ? parsed : undefined;
        const daysLeft = validTo ? Math.floor((validTo.getTime() - Date.now()) / 86_400_000) : undefined;
        resolve({
          checked: true,
          authorized: socket.authorized,
          valid: socket.authorized && (daysLeft ?? 0) > 0,
          error: socket.authorized ? undefined : String(socket.authorizationError ?? "certificate not trusted"),
          validTo: validTo?.toISOString(),
          daysLeft,
          issuer: typeof cert?.issuer?.O === "string" ? cert.issuer.O : Array.isArray(cert?.issuer?.O) ? cert.issuer.O[0] : undefined,
          protocol: socket.getProtocol() ?? undefined,
        });
      } catch (e) {
        resolve({ checked: true, valid: false, authorized: false, error: `could not read the certificate: ${(e as Error).message}` });
      } finally {
        socket.end();
      }
    });
    socket.on("error", (err) => resolve({ checked: true, valid: false, authorized: false, error: err.message }));
    socket.on("timeout", () => {
      socket.destroy();
      resolve({ checked: true, valid: false, authorized: false, error: "TLS handshake timed out" });
    });
  });
}

export interface EmailDnsInfo {
  checked: boolean;
  hasMx: boolean;
  spf?: string;
  dmarc?: string;
  /** The lookup failed (timeout, SERVFAIL), so a missing record can't be concluded. */
  spfUnknown?: boolean;
  dmarcUnknown?: boolean;
  dmarcPolicy?: string;
  dkimSelectors: string[];
}

const DKIM_SELECTORS = ["google", "selector1", "selector2", "default", "k1", "k2", "s1", "s2", "mail", "dkim", "resend", "mandrill", "smtp", "sig1", "zoho", "protonmail", "mxvault", "fm1", "everlytickey1", "pm", "amazonses"];

/** TXT records for a name; null when the lookup itself failed twice (as opposed to "no records"). */
async function txtOrUnknown(name: string): Promise<string[] | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const recs = await dns.resolveTxt(name);
      return recs.map((r) => r.join(""));
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "ENODATA" || code === "ENOTFOUND") return [];
    }
  }
  return null;
}

async function txt(name: string): Promise<string[]> {
  return (await txtOrUnknown(name)) ?? [];
}

/** Public DNS lookups for email authentication records. */
export async function inspectEmailDns(domain: string): Promise<EmailDnsInfo> {
  let hasMx = false;
  try {
    hasMx = (await dns.resolveMx(domain)).length > 0;
  } catch {
    hasMx = false;
  }
  const [rootOrNull, dmarcOrNull] = await Promise.all([txtOrUnknown(domain), txtOrUnknown(`_dmarc.${domain}`)]);
  const root = rootOrNull ?? [];
  const dmarcRecs = dmarcOrNull ?? [];
  const spf = root.find((r) => /^v=spf1/i.test(r));
  const dmarc = dmarcRecs.find((r) => /^v=DMARC1/i.test(r));
  const spfUnknown = rootOrNull === null;
  const dmarcUnknown = dmarcOrNull === null;
  const dmarcPolicy = dmarc?.match(/;\s*p=([a-z]+)/i)?.[1]?.toLowerCase();
  const dkimSelectors: string[] = [];
  await Promise.all(
    DKIM_SELECTORS.map(async (s) => {
      const name = `${s}._domainkey.${domain}`;
      const recs = await txt(name);
      if (recs.some((r) => /v=DKIM1|k=rsa|p=/i.test(r))) {
        dkimSelectors.push(s);
        return;
      }
      try {
        const cname = await dns.resolveCname(name);
        if (cname.length) dkimSelectors.push(s);
      } catch {
        /* none */
      }
    }),
  );
  return { checked: true, hasMx, spf, dmarc, dmarcPolicy, dkimSelectors, ...(spfUnknown ? { spfUnknown } : {}), ...(dmarcUnknown ? { dmarcUnknown } : {}) };
}

/** DNS TXT ownership verification: looksclear-verification=<token> */
export async function hasVerificationTxt(domain: string, token: string): Promise<boolean> {
  const recs = await txt(domain);
  const sub = await txt(`_looksclear.${domain}`);
  return [...recs, ...sub].some((r) => r.trim() === `looksclear-verification=${token}`);
}
