import http from "node:http";
import net from "node:net";
import type { AddressInfo } from "node:net";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BrowserSession } from "../src/engine/browser";
import { startGuardedProxy, type GuardedProxy } from "../src/engine/browser-proxy";
import { startServer } from "./helpers";

const proxies: GuardedProxy[] = [];

async function proxy(options: Parameters<typeof startGuardedProxy>[0] = {}): Promise<GuardedProxy> {
  const instance = await startGuardedProxy(options);
  proxies.push(instance);
  return instance;
}

function getThroughProxy(proxyUrl: string, target: string, host?: string): Promise<{ status: number; body: string }> {
  const address = new URL(proxyUrl);
  return new Promise((resolve, reject) => {
    const request = http.request({
      hostname: address.hostname,
      port: Number(address.port),
      method: "GET",
      path: target,
      headers: host ? { host } : undefined,
    }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => (body += chunk));
      response.on("error", reject);
      response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
    });
    request.once("error", reject);
    request.end();
  });
}

async function loopbackProxy(): Promise<GuardedProxy> {
  return proxy({
    resolve: async () => [{ address: "127.0.0.1", family: 4 }],
    isBlocked: () => false,
  });
}

async function startTcpServer(handler: (socket: net.Socket) => void): Promise<{ port: number; close: () => Promise<void> }> {
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    socket.once("close", () => sockets.delete(socket));
    handler(socket);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("TCP fixture did not bind to a port");
  return {
    port: address.port,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    },
  };
}

function openTunnel(proxyUrl: string, authority: string): Promise<net.Socket> {
  const address = new URL(proxyUrl);
  return new Promise((resolve, reject) => {
    const request = http.request({
      hostname: address.hostname,
      port: Number(address.port),
      method: "CONNECT",
      path: authority,
      headers: { host: authority },
    });
    request.once("connect", (_response, socket) => {
      socket.on("error", () => {});
      resolve(socket);
    });
    request.once("response", (response) => {
      response.on("error", reject);
      response.resume();
      reject(new Error(`CONNECT failed with ${response.statusCode}`));
    });
    request.once("error", reject);
    request.end();
  });
}

function waitForSocketClose(socket: net.Socket): Promise<void> {
  if (socket.destroyed) return Promise.resolve();
  return new Promise((resolve) => socket.once("close", () => resolve()));
}

function waitForSocketData(socket: net.Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once("data", () => resolve());
    socket.once("error", reject);
    socket.once("close", () => reject(new Error("Tunnel closed before receiving data")));
  });
}

async function healthyTarget() {
  return startServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/plain" });
    response.end("alive");
  });
}

async function assertNoUnhandledDuring(run: () => Promise<void>): Promise<void> {
  const uncaughtException = vi.fn();
  const unhandledRejection = vi.fn();
  process.on("uncaughtException", uncaughtException);
  process.on("unhandledRejection", unhandledRejection);
  try {
    await run();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect(uncaughtException).not.toHaveBeenCalled();
    expect(unhandledRejection).not.toHaveBeenCalled();
  } finally {
    process.off("uncaughtException", uncaughtException);
    process.off("unhandledRejection", unhandledRejection);
  }
}

async function expectProxySurvives(instance: GuardedProxy, healthyUrl: string, fail: () => Promise<void>): Promise<void> {
  await assertNoUnhandledDuring(async () => {
    await fail();
    expect(await getThroughProxy(instance.url, healthyUrl)).toEqual({ status: 200, body: "alive" });
    await expect(instance.close()).resolves.toBeUndefined();
  });
}

function abortHttpResponse(proxyUrl: string, target: string): Promise<void> {
  const address = new URL(proxyUrl);
  return new Promise((resolve, reject) => {
    let gotResponse = false;
    const request = http.request({
      hostname: address.hostname,
      port: Number(address.port),
      method: "GET",
      path: target,
    }, (response) => {
      gotResponse = true;
      response.on("error", () => {});
      response.once("close", resolve);
      response.once("data", () => response.destroy());
    });
    request.once("error", (error) => gotResponse ? resolve() : reject(error));
    request.end();
  });
}

function waitForResetResponse(proxyUrl: string, target: string): Promise<boolean> {
  const address = new URL(proxyUrl);
  return new Promise((resolve, reject) => {
    let gotResponse = false;
    const request = http.request({
      hostname: address.hostname,
      port: Number(address.port),
      method: "GET",
      path: target,
    }, (response) => {
      gotResponse = true;
      response.once("aborted", () => resolve(true));
      response.on("error", () => resolve(true));
      response.once("close", () => resolve(!response.complete));
      response.resume();
    });
    request.once("error", (error) => gotResponse ? resolve(true) : reject(error));
    request.end();
  });
}

function sendMalformedRequest(proxyUrl: string): Promise<void> {
  const address = new URL(proxyUrl);
  return new Promise((resolve) => {
    const socket = net.connect(Number(address.port), address.hostname);
    socket.on("error", () => {});
    socket.once("close", () => resolve());
    socket.once("connect", () => socket.write("not a valid request\r\n\r\n"));
  });
}

function connectThroughProxy(proxyUrl: string, authority: string): Promise<number> {
  const address = new URL(proxyUrl);
  return new Promise((resolve, reject) => {
    const request = http.request({
      hostname: address.hostname,
      port: Number(address.port),
      method: "CONNECT",
      path: authority,
      headers: { host: authority },
    });
    request.once("connect", (response, socket) => {
      socket.destroy();
      resolve(response.statusCode ?? 0);
    });
    request.once("response", (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    });
    request.once("error", reject);
    request.end();
  });
}

afterEach(async () => {
  await Promise.all(proxies.splice(0).map((instance) => instance.close()));
});

describe("guarded browser proxy", () => {
  it("refuses a blocked CONNECT target", async () => {
    const instance = await proxy({
      resolve: async () => [{ address: "10.0.0.8", family: 4 }],
    });

    expect(await connectThroughProxy(instance.url, "blocked.test:443")).toBe(403);
    expect(instance.blocked).toContain("blocked.test");
  });

  it("refuses an absolute-form HTTP request to a blocked target", async () => {
    const instance = await proxy({
      resolve: async () => [{ address: "10.0.0.8", family: 4 }],
    });

    expect((await getThroughProxy(instance.url, "http://blocked.test/private")).status).toBe(403);
    expect(instance.blocked).toContain("blocked.test");
  });

  it.each(["http://[::ffff:7f00:1]/", "http://169.254.169.254/"])("blocks private IP literal %s with the default predicate", async (target) => {
    const instance = await proxy();

    expect((await getThroughProxy(instance.url, target)).status).toBe(403);
  });

  it("fails closed when DNS resolution fails", async () => {
    const instance = await proxy({
      resolve: async () => {
        throw new Error("DNS failure");
      },
    });

    expect((await getThroughProxy(instance.url, "http://unknown.test/")).status).toBe(502);
    expect(instance.blocked).toContain("unknown.test");
  });

  it("blocks a hostname if any DNS answer is private", async () => {
    const instance = await proxy({
      resolve: async () => [
        { address: "8.8.8.8", family: 4 },
        { address: "10.0.0.8", family: 4 },
      ],
    });

    expect((await getThroughProxy(instance.url, "http://mixed.test/")).status).toBe(403);
    expect(instance.blocked).toContain("mixed.test");
  });

  it("connects to the vetted address and preserves the original Host header", async () => {
    let observedHost = "";
    const fixture = http.createServer((request, response) => {
      observedHost = request.headers.host ?? "";
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("proxied");
    });
    await new Promise<void>((resolve) => fixture.listen(0, "127.0.0.1", resolve));
    const port = (fixture.address() as AddressInfo).port;
    const instance = await proxy({
      resolve: async () => [{ address: "127.0.0.1", family: 4 }],
      isBlocked: () => false,
    });

    try {
      const response = await getThroughProxy(instance.url, `http://allowed.test:${port}/check`, `allowed.test:${port}`);
      expect(response).toEqual({ status: 200, body: "proxied" });
      expect(observedHost).toBe(`allowed.test:${port}`);
    } finally {
      fixture.closeAllConnections();
      await new Promise<void>((resolve, reject) => fixture.close((error) => (error ? reject(error) : resolve())));
    }
  });

  it("rejects plain-HTTP upgrades", async () => {
    const instance = await proxy();
    const address = new URL(instance.url);

    const status = await new Promise<number>((resolve, reject) => {
      const request = http.request({
        hostname: address.hostname,
        port: Number(address.port),
        path: "http://upgrade.test/socket",
        headers: { connection: "Upgrade", upgrade: "websocket" },
      });
      request.once("response", (response) => {
        response.resume();
        resolve(response.statusCode ?? 0);
      });
      request.once("upgrade", (_response, socket) => {
        socket.destroy();
        resolve(101);
      });
      request.once("error", reject);
      request.end();
    });

    expect(status).toBe(403);
  });

  it("survives a CONNECT client abort while upstream is writing", async () => {
    const upstream = await startTcpServer((socket) => {
      let remaining = 5 * 1024 * 1024;
      const chunk = Buffer.alloc(64 * 1024);
      const timer = setInterval(() => {
        if (socket.destroyed || remaining <= 0) {
          clearInterval(timer);
          return;
        }
        const size = Math.min(chunk.length, remaining);
        socket.write(chunk.subarray(0, size));
        remaining -= size;
      }, 1);
      socket.once("close", () => clearInterval(timer));
    });
    const healthy = await healthyTarget();
    const instance = await loopbackProxy();

    try {
      await expectProxySurvives(instance, healthy.url, async () => {
        const client = await openTunnel(instance.url, `stream.test:${upstream.port}`);
        const closed = waitForSocketClose(client);
        await waitForSocketData(client);
        client.destroy();
        await closed;
      });
    } finally {
      await Promise.all([upstream.close(), healthy.close()]);
    }
  });

  it("survives an upstream CONNECT reset during transfer", async () => {
    const upstream = await startTcpServer((socket) => {
      socket.write(Buffer.alloc(64 * 1024));
      // Reset once the client confirms it is receiving, not after a fixed delay: on a busy
      // machine a timer could fire before the proxy relayed any data, and the test would fail.
      socket.once("data", () => socket.resetAndDestroy());
    });
    const healthy = await healthyTarget();
    const instance = await loopbackProxy();

    try {
      await expectProxySurvives(instance, healthy.url, async () => {
        const client = await openTunnel(instance.url, `reset.test:${upstream.port}`);
        const closed = waitForSocketClose(client);
        await waitForSocketData(client);
        client.write("ack");
        await closed;
      });
    } finally {
      await Promise.all([upstream.close(), healthy.close()]);
    }
  });

  it("survives a plain-HTTP client abort during the response", async () => {
    const upstream = await startServer((_request, response) => {
      response.writeHead(200, { "content-type": "application/octet-stream" });
      const chunk = Buffer.alloc(64 * 1024);
      const timer = setInterval(() => {
        if (!response.destroyed && !response.writableEnded) response.write(chunk);
      }, 1);
      response.once("close", () => clearInterval(timer));
    });
    const healthy = await healthyTarget();
    const instance = await loopbackProxy();

    try {
      await expectProxySurvives(instance, healthy.url, () => abortHttpResponse(instance.url, `${upstream.url}/stream`));
    } finally {
      await Promise.all([upstream.close(), healthy.close()]);
    }
  });

  it("survives an upstream plain-HTTP reset during the response", async () => {
    const upstream = await startTcpServer((socket) => {
      socket.write("HTTP/1.1 200 OK\r\nContent-Length: 5242880\r\nConnection: close\r\n\r\n");
      socket.write(Buffer.alloc(64 * 1024));
      setTimeout(() => {
        if (!socket.destroyed) socket.resetAndDestroy();
      }, 10);
    });
    const healthy = await healthyTarget();
    const instance = await loopbackProxy();

    try {
      await expectProxySurvives(instance, healthy.url, async () => {
        expect(await waitForResetResponse(instance.url, `http://reset.test:${upstream.port}/stream`)).toBe(true);
      });
    } finally {
      await Promise.all([upstream.close(), healthy.close()]);
    }
  });

  it("destroys malformed requests without taking down the proxy", async () => {
    const healthy = await healthyTarget();
    const instance = await loopbackProxy();

    try {
      await expectProxySurvives(instance, healthy.url, () => sendMalformedRequest(instance.url));
    } finally {
      await healthy.close();
    }
  });
});

describe("Chromium through the guarded proxy", () => {
  let launchFailure: string | undefined;

  beforeAll(async () => {
    let browser: import("playwright").Browser | undefined;
    try {
      const { chromium } = await import("playwright");
      browser = await chromium.launch({ headless: true });
    } catch (error) {
      launchFailure = error instanceof Error ? error.message : String(error);
    } finally {
      await browser?.close();
    }
    if (process.env.CI && launchFailure) {
      throw new Error(`Chromium could not launch in CI: ${launchFailure}`);
    }
  });

  it("blocks a redirect to a private address before the fixture receives it", async ({ skip }) => {
    if (launchFailure) skip(`Cached Chromium could not launch: ${launchFailure}`);
    const fixtureHosts: string[] = [];
    const fixture = await startServer((request, response) => {
      fixtureHosts.push(request.headers.host ?? "");
      if (request.url === "/go") {
        response.writeHead(302, { location: `http://evil.test:${new URL(fixture.url).port}/` }).end();
        return;
      }
      response.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>Fixture</title><p>Local page</p>");
    });
    const port = new URL(fixture.url).port;
    let session: BrowserSession | null = null;
    try {
      session = await BrowserSession.open(false, {
        proxyOptions: {
          resolve: async (hostname) => [{
            address: hostname === "site.test" ? "127.0.0.1" : hostname === "evil.test" ? "127.0.0.2" : "8.8.8.8",
            family: 4,
          }],
          isBlocked: (address) => address === "127.0.0.2",
        },
      });
      expect(session).not.toBeNull();
      await session!.inspectHome(`http://site.test:${port}/go`, "site.test", null);
      expect(session!.blockedHosts).toContain("evil.test");
      expect(fixtureHosts).not.toContain(`evil.test:${port}`);
    } finally {
      await session?.close();
      await fixture.close();
    }
  }, 40_000);

  it("does not bypass the proxy for a direct loopback navigation", async ({ skip }) => {
    if (launchFailure) skip(`Cached Chromium could not launch: ${launchFailure}`);
    const fixtureHosts: string[] = [];
    const fixture = await startServer((_request, response) => {
      fixtureHosts.push("reached");
      response.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>Fixture</title>");
    });
    let session: BrowserSession | null = null;
    try {
      session = await BrowserSession.open(false, {
        routeHostIsPrivate: async () => false,
      });
      expect(session).not.toBeNull();
      await session!.inspectHome(fixture.url, "127.0.0.1", null);
      expect(session!.blockedHosts).toContain("127.0.0.1");
      expect(fixtureHosts).toEqual([]);
    } finally {
      await session?.close();
      await fixture.close();
    }
  }, 40_000);

  it("survives many subresources and a navigation away mid-load", async ({ skip }) => {
    if (launchFailure) skip(`Cached Chromium could not launch: ${launchFailure}`);
    const assetRequests: string[] = [];
    const fixture = await startServer((request, response) => {
      const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
      if (path === "/many") {
        const images = Array.from({ length: 48 }, (_, index) => `<img src="/asset/${index}">`).join("");
        response.writeHead(200, { "content-type": "text/html" });
        response.end(`<!doctype html><title>Many resources</title>${images}<script>setTimeout(() => location.href = "/away", 250)</script>`);
        return;
      }
      if (path.startsWith("/asset/")) {
        assetRequests.push(path);
        setTimeout(() => {
          if (!response.destroyed) response.writeHead(200, { "content-type": "image/png" }).end(Buffer.alloc(64));
        }, 100);
        return;
      }
      response.writeHead(200, { "content-type": "text/html" });
      response.end(`<!doctype html><title>${path === "/away" ? "Away" : "Healthy"}</title>`);
    });
    const port = new URL(fixture.url).port;
    const siteUrl = `http://site.test:${port}`;
    let session: BrowserSession | null = null;
    try {
      session = await BrowserSession.open(false, {
        proxyOptions: {
          resolve: async () => [{ address: "127.0.0.1", family: 4 }],
          isBlocked: () => false,
        },
        routeHostIsPrivate: async () => false,
      });
      expect(session).not.toBeNull();
      const result = await session!.render(`${siteUrl}/many`);
      expect(result?.finalUrl).toBe(`${siteUrl}/away`);
      expect(assetRequests.length).toBeGreaterThan(0);
      expect((await session!.render(`${siteUrl}/healthy`))?.status).toBe(200);
    } finally {
      await session?.close();
      await fixture.close();
    }
  }, 40_000);
});
