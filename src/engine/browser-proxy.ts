import dns from "node:dns/promises";
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import net from "node:net";
import { pipeline, type Duplex } from "node:stream";
import { isPrivateAddress } from "./net";

export interface GuardedProxyOptions {
  resolve?: (hostname: string) => Promise<{ address: string; family: number }[]>;
  isBlocked?: (address: string) => boolean;
  maxSockets?: number;
  idleTimeoutMs?: number;
}

export interface GuardedProxy {
  url: string;
  blocked: string[];
  close(): Promise<void>;
}

type ResolvedTarget =
  | { status: "ok"; address: string; family: number }
  | { status: "blocked" }
  | { status: "dns" };

function unbracket(hostname: string): string {
  return hostname.replace(/^\[(.*)\]$/, "$1");
}

function parseAuthority(authority: string, defaultPort: number): { hostname: string; port: number } | null {
  try {
    const url = new URL(`http://${authority}`);
    const hostname = unbracket(url.hostname);
    const port = Number(url.port || defaultPort);
    if (
      !hostname ||
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65_535 ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    ) return null;
    return { hostname, port };
  } catch {
    return null;
  }
}

function sendHttpError(response: ServerResponse, status: number): void {
  if (response.destroyed || response.writableEnded) return;
  if (response.headersSent) {
    response.destroy();
    return;
  }
  response.writeHead(status, { connection: "close", "content-length": "0" });
  response.end();
}

function sendConnectError(socket: Duplex, status: number): void {
  if (!socket.destroyed) socket.end(`HTTP/1.1 ${status} ${status === 403 ? "Forbidden" : "Bad Gateway"}\r\nConnection: close\r\n\r\n`);
}

export async function startGuardedProxy(opts: GuardedProxyOptions = {}): Promise<GuardedProxy> {
  const resolve = opts.resolve ?? ((hostname: string) => dns.lookup(hostname, { all: true }));
  const isBlocked = opts.isBlocked ?? isPrivateAddress;
  const maxSockets = Number.isSafeInteger(opts.maxSockets) && (opts.maxSockets ?? 0) > 0 ? opts.maxSockets! : 256;
  const idleTimeoutMs = Number.isFinite(opts.idleTimeoutMs) && (opts.idleTimeoutMs ?? 0) > 0 ? opts.idleTimeoutMs! : 30_000;
  const sockets = new Set<Duplex>();
  const blocked = new Set<string>();
  let closed = false;

  const trackSocket = (socket: Duplex): boolean => {
    if (closed || sockets.size >= maxSockets) {
      socket.destroy();
      return false;
    }
    sockets.add(socket);
    socket.on("error", () => {});
    if (socket instanceof net.Socket) {
      socket.setTimeout(idleTimeoutMs);
      socket.once("timeout", () => socket.destroy());
    }
    socket.once("close", () => sockets.delete(socket));
    return true;
  };

  const resolveTarget = async (input: string): Promise<ResolvedTarget> => {
    const hostname = unbracket(input);
    let addresses: { address: string; family: number }[];
    if (net.isIP(hostname)) {
      addresses = [{ address: hostname, family: net.isIPv4(hostname) ? 4 : 6 }];
    } else {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        addresses = await Promise.race([
          resolve(hostname),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("DNS lookup timed out")), idleTimeoutMs);
          }),
        ]);
      } catch {
        blocked.add(hostname);
        return { status: "dns" };
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    if (!addresses.length || addresses.some(({ address }) => !net.isIP(unbracket(address)))) {
      blocked.add(hostname);
      return { status: "dns" };
    }
    try {
      if (addresses.some(({ address }) => isBlocked(unbracket(address)))) {
        blocked.add(hostname);
        return { status: "blocked" };
      }
    } catch {
      blocked.add(hostname);
      return { status: "blocked" };
    }
    const address = unbracket(addresses[0].address);
    return { status: "ok", address, family: addresses[0].family || (net.isIPv4(address) ? 4 : 6) };
  };

  const server = createServer((request, response) => {
    void handleHttp(request, response);
  });

  async function handleHttp(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const upstreamState: { request?: ReturnType<typeof httpRequest> } = {};
    let upstreamResponse: IncomingMessage | undefined;
    const destroyUpstream = () => {
      upstreamState.request?.destroy();
      upstreamResponse?.destroy();
    };
    request.on("error", () => {
      destroyUpstream();
      if (!response.destroyed && !response.writableEnded) response.destroy();
    });
    request.on("aborted", () => {
      destroyUpstream();
      if (!response.destroyed && !response.writableEnded) response.destroy();
    });
    response.on("error", () => {
      request.destroy();
      destroyUpstream();
    });
    response.on("close", () => {
      if (!response.writableEnded) {
        request.destroy();
        destroyUpstream();
      }
    });

    let target: URL;
    try {
      target = new URL(request.url ?? "");
    } catch {
      sendHttpError(response, 403);
      return;
    }
    if (target.protocol !== "http:" || target.username || target.password) {
      sendHttpError(response, 403);
      return;
    }
    const destination = await resolveTarget(target.hostname);
    if (closed || request.destroyed || response.destroyed) return;
    if (destination.status !== "ok") {
      sendHttpError(response, destination.status === "blocked" ? 403 : 502);
      return;
    }

    const headers = { ...request.headers };
    delete headers["proxy-connection"];
    delete headers["proxy-authorization"];
    headers.host = request.headers.host ?? target.host;
    const upstream = httpRequest({
      hostname: destination.address,
      family: destination.family,
      port: Number(target.port || 80),
      path: `${target.pathname}${target.search}`,
      method: request.method,
      headers,
      agent: false,
    }, (responseFromUpstream) => {
      upstreamResponse = responseFromUpstream;
      upstreamResponse.on("error", () => {
        request.destroy();
        upstream?.destroy();
        if (!response.destroyed) response.destroy();
      });
      if (response.destroyed) {
        upstreamResponse.destroy();
        return;
      }
      response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
      pipeline(upstreamResponse, response, (error) => {
        if (!error) return;
        request.destroy();
        upstream.destroy();
      });
    });
    upstreamState.request = upstream;
    let socketLimit = false;
    upstream.once("socket", (socket) => {
      if (!trackSocket(socket)) {
        socketLimit = true;
        upstream.destroy(new Error("Proxy socket limit reached"));
      }
    });
    upstream.on("error", () => {
      sendHttpError(response, socketLimit ? 503 : 502);
      request.destroy();
      upstreamResponse?.destroy();
    });
    pipeline(request, upstream, (error) => {
      if (!error) return;
      if (!response.headersSent) sendHttpError(response, socketLimit ? 503 : 502);
      upstream.destroy();
    });
  }

  server.on("connection", (socket) => {
    trackSocket(socket);
  });
  server.on("clientError", (_error, socket) => {
    socket.destroy();
  });

  server.on("connect", (request, client, head) => {
    void handleConnect(request, client, head);
  });

  async function handleConnect(request: IncomingMessage, client: Duplex, head: Buffer): Promise<void> {
    const authority = parseAuthority(request.url ?? "", 443);
    if (!authority) {
      sendConnectError(client, 403);
      return;
    }
    const destination = await resolveTarget(authority.hostname);
    if (closed || client.destroyed) return;
    if (destination.status !== "ok") {
      sendConnectError(client, destination.status === "blocked" ? 403 : 502);
      return;
    }
    const upstream = net.connect({ host: destination.address, family: destination.family, port: authority.port });
    if (!trackSocket(upstream)) {
      sendConnectError(client, 503);
      return;
    }
    let connected = false;
    let responded = false;
    const failBeforeConnect = () => {
      if (responded) return;
      responded = true;
      sendConnectError(client, 502);
    };
    client.on("error", () => upstream.destroy());
    client.on("close", () => upstream.destroy());
    upstream.on("error", () => {
      if (!connected) failBeforeConnect();
      else client.destroy();
    });
    upstream.on("close", () => {
      if (!connected) failBeforeConnect();
      else client.destroy();
    });
    upstream.once("connect", () => {
      if (client.destroyed || closed) {
        upstream.destroy();
        return;
      }
      connected = true;
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length) upstream.write(head);
      client.pipe(upstream);
      upstream.pipe(client);
    });
  }

  server.on("upgrade", (_request, socket) => {
    sendConnectError(socket, 403);
  });
  server.on("error", () => {});

  await new Promise<void>((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolveListen();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Guarded proxy did not bind to a TCP port");

  let closePromise: Promise<void> | undefined;
  return {
    url: `http://127.0.0.1:${address.port}`,
    get blocked() {
      return [...blocked];
    },
    close() {
      if (!closePromise) {
        closed = true;
        for (const socket of sockets) socket.destroy();
        closePromise = new Promise((resolveClose) => {
          if (!server.listening) {
            resolveClose();
            return;
          }
          server.close(() => resolveClose());
        });
      }
      return closePromise;
    },
  };
}
