import { createServer } from "node:http";
import * as cheerio from "cheerio";
import { afterEach, describe, expect, it } from "vitest";
import { scanWebsite } from "../src";
import { ScanBlockedError } from "../src/engine";
import { HttpClient, ScanTimeoutError, type FetchResult } from "../src/engine/net";
import { parsePage } from "../src/engine/page";
import { startServer } from "./helpers";

const sites: { close: () => Promise<void> }[] = [];

afterEach(async () => {
  await Promise.all(sites.splice(0).map((site) => site.close()));
});

function remember<T extends { close: () => Promise<void> }>(site: T): T {
  sites.push(site);
  return site;
}

function visibleText($: cheerio.CheerioAPI): string {
  $("script, style, noscript, template, svg, iframe, head").remove();
  const parts: string[] = [];
  $("body")
    .find("*")
    .addBack()
    .contents()
    .each((_, node) => {
      if (node.type === "text") {
        const text = (node as { data: string }).data;
        if (text && text.trim()) parts.push(text.trim());
      }
    });
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

describe("malformed and unusual responses", () => {
  it("completes scans on unclosed HTML, invalid UTF-8, and deeply nested markup", async () => {
    const responses = new Map([
      ["/unclosed", Buffer.from("<html><body><p>unclosed <div>nested")],
      ["/garbage", Buffer.from([0x3c, 0x68, 0x74, 0x6d, 0x6c, 0xff, 0xfe, 0x00, 0x3e])],
      ["/nested", Buffer.from(`<html><body>${"<div>".repeat(5_000)}nested${"</div>".repeat(5_000)}</body></html>`)],
    ]);
    const site = remember(await startServer((request, response) => {
      if (request.url === "/robots.txt") {
        response.writeHead(404).end();
        return;
      }
      const body = responses.get(request.url ?? "/unclosed") ?? responses.get("/unclosed")!;
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(body);
    }));
    for (const pathname of responses.keys()) {
      const result = await scanWebsite(`${site.url}${pathname}`, { allowPrivateTargets: true });
      expect(result.summary.pagesScanned).toHaveLength(1);
    }
  });

  it("preserves links and visible text in realistic 300-level unclosed markup", () => {
    const nested = Array.from({ length: 150 }, (_, index) => `<div data-section="${index}"><span>section ${index} `).join("");
    const body = `<!doctype html><html><body>${nested}<a href="/privacy-policy">Privacy policy</a><a href="/terms">Terms and conditions</a><a href="/contact">Contact</a>Last section text`;
    const base = "https://shop.example/";
    const response: FetchResult = {
      url: base,
      finalUrl: base,
      status: 200,
      headers: {},
      setCookies: [],
      body,
      bytes: Buffer.byteLength(body),
      truncated: false,
      ttfbMs: 0,
      redirects: [],
      contentType: "text/html",
    };
    const plain = cheerio.load(body);
    const expectedText = visibleText(cheerio.load(body));
    const expectedLinks = plain("a[href]")
      .toArray()
      .map((element) => ({
        href: new URL(plain(element).attr("href")!, base).toString(),
        text: plain(element).text().trim(),
      }));
    const parsed = parsePage(response, ["home"]);

    expect(parsed.links.map(({ href, text }) => ({ href, text }))).toEqual(expectedLinks);
    expect(parsed.text).toBe(expectedText);
  });

  it("completes scans when the homepage is not HTML", async () => {
    const site = remember(await startServer((request, response) => {
      response.writeHead(request.url === "/robots.txt" ? 404 : 200, { "content-type": request.url === "/robots.txt" ? "text/plain" : "application/octet-stream" });
      response.end("binary-ish response");
    }));
    const result = await scanWebsite(site.url, { allowPrivateTargets: true });
    expect(result.summary.pagesScanned[0].status).toBe(200);
  });

  it("truncates a body larger than 3 MB and still completes a scan", async () => {
    const body = `<html><head><title>Large page</title></head><body>${"catalog item text ".repeat(190_000)}</body></html>`;
    const site = remember(await startServer((request, response) => {
      response.writeHead(request.url === "/robots.txt" ? 404 : 200, { "content-type": request.url === "/robots.txt" ? "text/plain" : "text/html" });
      response.end(request.url === "/robots.txt" ? "" : body);
    }));
    const response = await new HttpClient({ allowPrivate: true }).get(site.url);
    expect(response?.truncated).toBe(true);
    const result = await scanWebsite(site.url, { allowPrivateTargets: true });
    expect(result.summary.pagesScanned[0].status).toBe(200);
  });

  it("reports redirect loops as unreachable", async () => {
    const site = remember(await startServer((request, response) => {
      if (request.url === "/robots.txt") response.writeHead(404).end();
      else response.writeHead(302, { location: "/loop" }).end();
    }));
    await expect(scanWebsite(site.url, { allowPrivateTargets: true })).rejects.toMatchObject({ name: "ScanBlockedError", reason: "unreachable" } satisfies Partial<ScanBlockedError>);
  });

  it("returns a result even when every response is HTTP 500", async () => {
    const site = remember(await startServer((_, response) => {
      response.writeHead(500, { "content-type": "text/html" }).end("<html><body>Unavailable</body></html>");
    }));
    const result = await scanWebsite(site.url, { allowPrivateTargets: true });
    expect(result.summary.pagesScanned[0].status).toBe(500);
  });

  it("rejects with ScanTimeoutError when a local page never responds", async () => {
    const site = remember(await startServer((request, response) => {
      if (request.url === "/robots.txt") response.writeHead(404).end();
    }));
    const started = Date.now();
    await expect(scanWebsite(site.url, { allowPrivateTargets: true, timeoutMs: 3_000 })).rejects.toBeInstanceOf(ScanTimeoutError);
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("aborts a slow-drip response at the overall scan deadline", async () => {
    const site = remember(await startServer((request, response) => {
      if (request.url === "/robots.txt") {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { "content-type": "text/html" });
      response.write("<html><body>");
      const interval = setInterval(() => response.write("slow content "), 500);
      response.on("close", () => clearInterval(interval));
    }));
    const started = Date.now();
    await expect(scanWebsite(site.url, { allowPrivateTargets: true, timeoutMs: 3_000 })).rejects.toBeInstanceOf(ScanTimeoutError);
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("rejects when the overall deadline aborts a built-in rule fetch in flight", async () => {
    let markRequested!: () => void;
    const requested = new Promise<void>((resolve) => {
      markRequested = resolve;
    });
    const site = remember(await startServer((request, response) => {
      if (request.url === "/robots.txt") {
        response.writeHead(404).end();
      } else if (request.url === "/") {
        response.writeHead(200, { "content-type": "text/html" }).end('<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body><a href="/.env">Configuration</a></body></html>');
      } else if (request.url === "/.env") {
        markRequested();
        const timer = setTimeout(() => response.writeHead(200, { "content-type": "text/plain" }).end("DATABASE_URL=not-a-real-secret"), 20_000);
        response.on("close", () => clearTimeout(timer));
      } else {
        response.writeHead(404).end();
      }
    }));

    const scan = scanWebsite(site.url, { allowPrivateTargets: true, timeoutMs: 6_000 });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Built-in rule did not request the referenced file")), 4_500);
      requested.then(() => {
        clearTimeout(timer);
        resolve();
      }, reject);
    });
    await expect(scan).rejects.toBeInstanceOf(ScanTimeoutError);
  }, 10_000);

  it("obeys robots.txt Disallow for LooksClearBot", async () => {
    const site = remember(await startServer((request, response) => {
      if (request.url === "/robots.txt") {
        response.writeHead(200, { "content-type": "text/plain" }).end("User-agent: looksclearbot\nDisallow: /\n");
        return;
      }
      response.writeHead(200, { "content-type": "text/html" }).end("<title>Should not scan</title>");
    }));
    await expect(scanWebsite(site.url, { allowPrivateTargets: true })).rejects.toMatchObject({ name: "ScanBlockedError", reason: "robots" } satisfies Partial<ScanBlockedError>);
  });

  it("classifies a closed local port as unreachable", async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
    const address = closed.address();
    if (!address || typeof address === "string") throw new Error("Expected a TCP port");
    await new Promise<void>((resolve, reject) => closed.close((error) => (error ? reject(error) : resolve())));
    await expect(scanWebsite(`http://127.0.0.1:${address.port}`, { allowPrivateTargets: true })).rejects.toMatchObject({ name: "ScanBlockedError", reason: "unreachable" } satisfies Partial<ScanBlockedError>);
  });

  it("finishes when a linked policy page accepts but never responds", async () => {
    const site = remember(await startServer((request, response) => {
      if (request.url === "/robots.txt") {
        response.writeHead(404).end();
      } else if (request.url === "/") {
        response.writeHead(200, { "content-type": "text/html" }).end('<html><body><a href="/privacy-policy">Privacy policy</a><p>Shop online</p></body></html>');
      }
    }));
    const started = Date.now();
    const result = await scanWebsite(site.url, { allowPrivateTargets: true });
    const durationMs = Date.now() - started;
    console.info(`Nonresponsive policy page scan completed in ${durationMs}ms`);
    expect(result.summary.pagesScanned).toHaveLength(1);
    expect(durationMs).toBeLessThan(40_000);
  }, 50_000);
});
