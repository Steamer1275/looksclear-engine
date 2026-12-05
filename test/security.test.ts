import { describe, expect, it, vi } from "vitest";
import { fetch as undiciFetch, Response } from "undici";
import { scanWebsite } from "../src";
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
    "192.0.2.1",
    "192.168.1.1",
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

  it.each(["8.8.8.8", "1.1.1.1", "2606:4700::1111", "::ffff:8.8.8.8", "::8.8.8.8", "64:ff9b::808:808"])("allows public address %s", (address) => {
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
