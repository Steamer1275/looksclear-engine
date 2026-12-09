// A tiny static server for the demo fixture. It only ever listens on 127.0.0.1.
//
//   node fixture/server.mjs            serves the "before" site on http://127.0.0.1:4319/
//   node fixture/server.mjs after      serves the fixed "after" site
//   node fixture/server.mjs --port 8080
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
};

// Response headers for each version of the site. "before" announces its server software and sets a
// session cookie with no flags; "after" sends the usual security headers instead.
const HEADERS = {
  before: {
    "Server": "nginx/1.18.0",
    "X-Powered-By": "Express 4.16.0",
    "Set-Cookie": "sid=demo-session-0001; Path=/",
  },
  after: {
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Set-Cookie": "sid=demo-session-0001; Path=/; HttpOnly; Secure; SameSite=Lax",
  },
};

/** Start the fixture. Resolves to { url, close }. Port 0 picks a free port. */
export function startFixture({ version = "before", port = 0 } = {}) {
  if (!(version in HEADERS)) throw new Error(`Unknown fixture version: ${version}`);
  const root = join(here, version);
  const headers = HEADERS[version];
  const server = createServer(async (req, res) => {
    let path;
    try {
      path = decodeURIComponent(new URL(req.url ?? "/", "http://127.0.0.1").pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    const file = normalize(join(root, path.endsWith("/") ? `${path}index.html` : path));
    if (!file.startsWith(root + sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", ...headers }).end(body);
    } catch {
      res.writeHead(404, { "Content-Type": "text/html; charset=utf-8", ...headers })
        .end("<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Not found</title></head><body><h1>Not found</h1></body></html>");
    }
  });
  return new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();
      resolvePromise({
        url: `http://127.0.0.1:${address.port}/`,
        close: () =>
          new Promise((done) => {
            server.close(() => done());
            server.closeAllConnections();
          }),
      });
    });
  });
}

// Run directly: node fixture/server.mjs [before|after] [--port N]
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const version = args.find((a) => a === "before" || a === "after") ?? "before";
  const portIndex = args.indexOf("--port");
  const port = portIndex >= 0 ? Number(args[portIndex + 1]) : 4319;
  let site;
  try {
    site = await startFixture({ version, port });
  } catch (error) {
    // Never fall back to another port quietly: a scanner pointed at this port would scan whatever else is there.
    if (error.code === "EADDRINUSE") console.error(`Port ${port} is already in use. Pick another with --port.`);
    else console.error(error.message);
    process.exit(1);
  }
  console.log(`Kettle & Leaf demo fixture (${version}) at ${site.url}  (Ctrl+C to stop)`);
}
