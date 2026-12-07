import { afterEach, describe, expect, it, vi } from "vitest";
import { fetch as undiciFetch, Response } from "undici";
import { runScan, scanWebsite } from "../src";
import { ScanBlockedError } from "../src/engine";
import { BlockedTargetError, guardedFetch, guardedLookup, HttpClient, InvalidUrlError, isLocalHostname, isPrivateAddress, normaliseTarget } from "../src/engine/net";

describe("private address classification", () => {
  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "127.0.0.1",
    "100.64.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "192.0.0.1",
    "192.0.0.170",
    "192.0.2.1",
    "192.168.1.1",
    "168.63.129.16",
    "198.18.0.1",
    "198.19.255.254",
    "198.51.100.1",
    "203.0.113.42",
    "224.0.0.1",
    "255.255.255.255",
    "fd00:ec2::254",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::7f00:1",
    "64:ff9b::7f00:1",
    "64:ff9b:1::808:808",
    "2002:7f00:1::",
    "2001::1",
    "2001:db8::1",
    "fc00::1",
    "fd00::1",
    "fe80::1",
    "febf::1",
    "fec0::1",
    "ff02::1",
    "0x7f.1",
    "0x7f.0.0.1",
    "0177.0.0.1",
    "2130706433",
  ])("blocks %s", (address) => {
    expect(isPrivateAddress(address), address).toBe(true);
  });

  it.each([
    "8.8.8.8",
    "1.1.1.1",
    "2606:4700::1111",
    "::ffff:8.8.8.8",
    "::8.8.8.8",
    "64:ff9b::808:808",
    // 192.0.0.0/16 is mostly ordinary public space: only 192.0.0.0/24 and 192.0.2.0/24 are special-purpose.
    "192.0.1.1",
    "192.0.78.24",
    "192.0.3.1",
    "168.63.129.17",
  ])("allows public address %s", (address) => {
    expect(isPrivateAddress(address), address).toBe(false);
  });

  it.each([
    "localhost",
    "foo.localhost",
    "local.test",
    "127.0.0.1",
    "0x7f.1",
    "2130706433",
    "[::1]",
    "[::ffff:7f00:1]",
    "[::ffff:127.0.0.1]",
    "[::7f00:1]",
    "[64:ff9b::7f00:1]",
    "[2002:7f00:1::]",
    "[fec0::1]",
  ])("treats %s as local", (hostname) => {
    expect(isLocalHostname(hostname), hostname).toBe(true);
  });

  it.each(["example.com", "8.8.8.8", "2606:4700::1111"])("does not treat %s as local", (hostname) => {
    expect(isLocalHostname(hostname), hostname).toBe(false);
  });
});

describe("scan target validation", () => {
  it("blocks an IP-literal private target in HttpClient", async () => {
    await expect(new HttpClient().get("http://127.0.0.1/")).rejects.toBeInstanceOf(BlockedTargetError);
  });

  it("rejects private targets before making a request", async () => {
    await expect(scanWebsite("http://127.0.0.1:1")).rejects.toMatchObject({ name: "ScanBlockedError", reason: "private" } satisfies Partial<ScanBlockedError>);
  });

  it.each([
    ["ftp://example.com", "Enter a full domain, like example.com"],
    ["https://user:pass@example.com", "URLs with credentials can't be scanned"],
    ["localhost-no-dot", "Enter a full domain, like example.com"],
    ["https://[", "Invalid URL"],
  ])("throws InvalidUrlError for %s with the existing message", (url, message) => {
    expect(() => normaliseTarget(url)).toThrowError(InvalidUrlError);
    expect(() => normaliseTarget(url)).toThrow(message);
  });
});

describe("connection-time SSRF checks", () => {
  it("blocks a DNS answer that changes from public to private before dispatch", async () => {
    let lookupCount = 0;
    const lookup = guardedLookup(false, async () => {
      lookupCount++;
      return [{ address: lookupCount === 1 ? "8.8.8.8" : "127.0.0.1", family: 4 }];
    });
    const callLookup = () => new Promise<{ error: NodeJS.ErrnoException | null; address: string | import("node:dns").LookupAddress[] }>((resolve) => {
      lookup("rebind.test", { all: true }, (error, address) => resolve({ error, address }));
    });
    expect((await callLookup()).error).toBeNull();
    const second = await callLookup();
    expect(second.error).toBeInstanceOf(BlockedTargetError);
    expect(lookupCount).toBe(2);
  });

  it("blocks a DNS answer that mixes public and private addresses", async () => {
    const lookup = guardedLookup(false, async () => [
      { address: "8.8.8.8", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ]);
    const error = await new Promise<NodeJS.ErrnoException | null>((resolve) => {
      lookup("mixed.example", { all: false }, (err) => resolve(err));
    });
    expect(error).toBeInstanceOf(BlockedTargetError);
  });

  it("reports an empty DNS answer as not found instead of crashing", async () => {
    const lookup = guardedLookup(false, async () => []);
    const error = await new Promise<NodeJS.ErrnoException | null>((resolve) => {
      lookup("empty.example", { all: false }, (err) => resolve(err));
    });
    expect(error?.code).toBe("ENOTFOUND");
  });

  it("revalidates a public-looking redirect before following it", async () => {
    const fetcher = vi.fn<typeof undiciFetch>(async () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/private" } }));
    await expect(guardedFetch("http://8.8.8.8/start", false, {}, 500_000, fetcher)).rejects.toBeInstanceOf(BlockedTargetError);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("stops guarded redirects at the configured hop limit", async () => {
    const fetcher = vi.fn<typeof undiciFetch>(async () => new Response(null, { status: 302, headers: { location: "/next" } }));
    await expect(guardedFetch("http://8.8.8.8/start", false, {}, 500_000, fetcher)).rejects.toThrow("Too many redirects");
    expect(fetcher).toHaveBeenCalledTimes(6);
  });
});

describe("verified mode gate", () => {
  const base = {
    url: "https://example.com",
    questionnaire: {},
    jurisdictions: ["UK", "EU", "US"],
    allowedPacks: [],
    useBrowser: false,
    useAI: false,
  } satisfies Omit<import("../src").ScanOptions, "mode">;

  it("refuses verified mode without an explicit ownership assertion, before any request", async () => {
    const onRequest = vi.fn();
    await expect(runScan({ ...base, mode: "verified", onRequest })).rejects.toThrow(TypeError);
    await expect(runScan({ ...base, mode: "verified", ownershipVerified: false, onRequest })).rejects.toThrow(/ownershipVerified: true/);
    expect(onRequest).not.toHaveBeenCalled();
  });

  it("refuses an unknown mode instead of falling back silently", async () => {
    const onRequest = vi.fn();
    await expect(runScan({ ...base, mode: "aggressive" as "passive", onRequest })).rejects.toThrow(/Unknown scan mode/);
    expect(onRequest).not.toHaveBeenCalled();
  });

  it("still applies the private-target block when ownership is asserted", async () => {
    await expect(runScan({ ...base, url: "http://127.0.0.1:1", mode: "verified", ownershipVerified: true })).rejects.toMatchObject({ name: "ScanBlockedError", reason: "private" });
  });
});

describe("bot identity", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("points site owners at the engine's own scanning notes by default", async () => {
    vi.stubEnv("LOOKSCLEAR_BOT_INFO_URL", "");
    vi.resetModules();
    const { USER_AGENT, MOBILE_USER_AGENT } = await import("../src/engine/net");
    expect(USER_AGENT).toBe("Mozilla/5.0 (compatible; LooksClearBot/1.0; +https://github.com/Steamer1275/looksclear-engine/blob/main/SECURITY.md)");
    expect(MOBILE_USER_AGENT).toContain("LooksClearBot/1.0; +https://github.com/Steamer1275/looksclear-engine/blob/main/SECURITY.md");
  });

  it("lets an operator point the user agent at its own policy", async () => {
    vi.stubEnv("LOOKSCLEAR_BOT_INFO_URL", "https://scanner.example/policy");
    vi.resetModules();
    const { USER_AGENT } = await import("../src/engine/net");
    expect(USER_AGENT).toContain("+https://scanner.example/policy)");
  });

  it.each(["javascript:alert(1)", "https://bad.example/a b", "not a url"])("ignores an unsafe policy URL %s", async (value) => {
    vi.stubEnv("LOOKSCLEAR_BOT_INFO_URL", value);
    vi.resetModules();
    const { USER_AGENT } = await import("../src/engine/net");
    expect(USER_AGENT).toContain("+https://github.com/Steamer1275/looksclear-engine/blob/main/SECURITY.md)");
  });
});
