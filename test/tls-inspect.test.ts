import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inspectTls } from "../src/engine/dnstls";

const mocks = vi.hoisted(() => ({
  lookup: vi.fn(),
  connect: vi.fn(),
  peer: { cert: {} as Record<string, unknown>, authorized: false, authorizationError: undefined as string | undefined },
  sockets: [] as { write: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn> }[],
}));

vi.mock("node:dns/promises", () => ({ default: { lookup: mocks.lookup }, lookup: mocks.lookup }));

vi.mock("node:tls", () => {
  mocks.connect.mockImplementation((_options: unknown, onSecureConnect: () => void) => {
    const socket = Object.assign(new EventEmitter(), {
      authorized: mocks.peer.authorized,
      authorizationError: mocks.peer.authorizationError,
      getPeerCertificate: () => mocks.peer.cert,
      getProtocol: () => "TLSv1.3",
      write: vi.fn(),
      end: vi.fn(),
      destroy: vi.fn(),
    });
    mocks.sockets.push(socket);
    queueMicrotask(onSecureConnect);
    return socket;
  });
  return { default: { connect: mocks.connect }, connect: mocks.connect };
});


afterEach(() => {
  mocks.lookup.mockReset();
  mocks.connect.mockClear();
  mocks.sockets.length = 0;
  mocks.peer.cert = {};
  mocks.peer.authorized = false;
  mocks.peer.authorizationError = undefined;
});

describe("inspectTls", () => {
  it("reports a certificate with a malformed expiry date instead of crashing the process", async () => {
    mocks.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    mocks.peer.cert = { valid_to: "not a date", issuer: { O: "Example CA" } };
    mocks.peer.authorizationError = "CERT_NOT_YET_VALID";

    const info = await inspectTls("example.com", false);

    expect(info).toMatchObject({ checked: true, authorized: false, valid: false, error: "CERT_NOT_YET_VALID", issuer: "Example CA" });
    expect(info.validTo).toBeUndefined();
    expect(info.daysLeft).toBeUndefined();
  });

  it("reads a trusted certificate's expiry and closes the connection without sending data", async () => {
    mocks.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    mocks.peer.cert = { valid_to: "Jan  1 00:00:00 2099 GMT", issuer: { O: "Example CA" } };
    mocks.peer.authorized = true;

    const info = await inspectTls("example.com", false);

    expect(info).toMatchObject({ checked: true, authorized: true, valid: true, validTo: "2099-01-01T00:00:00.000Z", protocol: "TLSv1.3" });
    expect(info.daysLeft).toBeGreaterThan(0);
    expect(mocks.connect).toHaveBeenCalledTimes(1);
    expect(mocks.connect.mock.calls[0][0]).toMatchObject({ host: "93.184.216.34", servername: "example.com", rejectUnauthorized: false });
    expect(mocks.sockets[0].write).not.toHaveBeenCalled();
    expect(mocks.sockets[0].end).toHaveBeenCalledTimes(1);
  });

  it("reports an untrusted certificate from socket.authorizationError", async () => {
    mocks.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    mocks.peer.cert = { valid_to: "Jan  1 00:00:00 2099 GMT" };
    mocks.peer.authorizationError = "DEPTH_ZERO_SELF_SIGNED_CERT";

    const info = await inspectTls("example.com", false);

    expect(info).toMatchObject({ checked: true, authorized: false, valid: false, error: "DEPTH_ZERO_SELF_SIGNED_CERT" });
  });

  it("does not connect when the hostname resolves to a private address", async () => {
    mocks.lookup.mockResolvedValue([{ address: "10.0.0.5", family: 4 }]);

    const info = await inspectTls("internal.example", false);

    expect(info).toMatchObject({ checked: false, valid: false, error: "private address" });
    expect(mocks.connect).not.toHaveBeenCalled();
  });
});
