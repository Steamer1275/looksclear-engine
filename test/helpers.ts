import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export type RequestHandler = (request: IncomingMessage, response: ServerResponse) => void | Promise<void>;

export async function startServer(handler: RequestHandler): Promise<{ server: Server; url: string; close: () => Promise<void> }> {
  const server = createServer((request, response) => {
    void Promise.resolve(handler(request, response)).catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Fixture server did not bind to a TCP port");
  return {
    server,
    url: `http://127.0.0.1:${address.port}`,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    },
  };
}

const fixturePages: Record<string, string> = {
  "/": "home.html",
  "/privacy-policy": "privacy-policy.html",
  "/cookie-policy": "cookie-policy.html",
  "/terms": "terms.html",
  "/returns": "returns.html",
  "/contact": "contact.html",
  "/accessibility": "accessibility.html",
};

export async function readFixture(shop: "good-shop" | "bad-shop", filename: string): Promise<Buffer> {
  return readFile(fileURLToPath(new URL(`./fixtures/${shop}/${filename}`, import.meta.url)));
}

export function fixtureHandler(shop: "good-shop" | "bad-shop"): RequestHandler {
  return async (request, response) => {
    const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    if (path === "/robots.txt") {
      response.writeHead(404, { "content-type": "text/plain" });
      response.end();
      return;
    }
    const file = fixturePages[path];
    if (!file) {
      response.writeHead(404, { "content-type": "text/html" });
      response.end("<!doctype html><title>Not found</title>");
      return;
    }
    const headers: Record<string, string> = { "content-type": "text/html; charset=utf-8" };
    if (shop === "good-shop") {
      Object.assign(headers, {
        "content-security-policy": "default-src 'self'",
        "strict-transport-security": "max-age=31536000; includeSubDomains",
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY",
        "referrer-policy": "strict-origin-when-cross-origin",
        "permissions-policy": "camera=(), microphone=()",
      });
    }
    response.writeHead(200, headers);
    response.end(await readFixture(shop, file));
  };
}
