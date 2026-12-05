import { afterEach, describe, expect, it, vi } from "vitest";
import { DETECTORS } from "../src/detectors";
import { RULES } from "../src/rules";

const dnsMock = vi.hoisted(() => ({ lookup: vi.fn(), resolveCname: vi.fn() }));

vi.mock("node:dns/promises", () => ({
  default: { lookup: dnsMock.lookup, resolveCname: dnsMock.resolveCname },
  lookup: dnsMock.lookup,
  resolveCname: dnsMock.resolveCname,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  dnsMock.lookup.mockReset();
  dnsMock.resolveCname.mockReset();
});

function rule(id: string) {
  return RULES.find((candidate) => candidate.id === id)!;
}

async function run(id: string, context: unknown) {
  const selected = rule(id);
  return DETECTORS[selected.detection.detector](context as never, selected);
}

function expectFinding(id: string, findings: Awaited<ReturnType<typeof run>>, severity: string, confidence: number) {
  expect(findings).toHaveLength(1);
  expect(findings[0]?.ruleId).toBe(id);
  expect(findings[0]?.severity ?? rule(id).severity).toBe(severity);
  expect(findings[0]?.confidence ?? 0.8).toBe(confidence);
}

describe("rules using external data", () => {
  it("SEC-001 flags an invalid TLS certificate but accepts a healthy one", async () => {
    expectFinding("SEC-001", await run("SEC-001", {
      isLocal: false,
      tls: { checked: true, authorized: false, error: "certificate expired" },
    }), "critical", 0.95);
    expect(await run("SEC-001", {
      isLocal: false,
      tls: { checked: true, authorized: true, daysLeft: 90, protocol: "TLSv1.3" },
    })).toEqual([]);
  });

  it("SEC-014 reports mocked OSV vulnerabilities and accepts an unaffected version", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ vulns: [{ id: "GHSA-fixture", database_specific: { severity: "HIGH" } }] }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const context = (version: string) => ({
      pages: [{
        finalUrl: "https://shop.example/",
        scripts: [{ src: `https://cdn.example/jquery@${version}/jquery.min.js` }],
        stylesheets: [],
      }],
      assets: [],
      technologies: [],
    });
    expectFinding("SEC-014", await run("SEC-014", context("1.0.0")), "high", 0.85);

    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => ({ vulns: [] }),
    })));
    expect(await run("SEC-014", context("1.0.1"))).toEqual([]);
  });

  it("SEC-025 identifies a dangling DNS target and ignores a healthy subdomain", async () => {
    dnsMock.resolveCname.mockResolvedValue(["unclaimed.github.io"]);
    dnsMock.lookup.mockResolvedValue({ address: "203.0.113.10", family: 4 });
    const context = (body: string) => ({
      isLocal: false,
      domain: "example.com",
      hostname: "www.example.com",
      options: { mode: "passive" },
      pages: [{
        links: [{ href: "https://blog.example.com/", text: "Blog" }],
        scripts: [],
        images: [],
        iframes: [],
        stylesheets: [],
      }],
      http: { get: vi.fn(async () => ({ body })) },
    });
    expectFinding("SEC-025", await run("SEC-025", context("There isn't a GitHub Pages site here")), "critical", 0.9);

    dnsMock.resolveCname.mockResolvedValue(["active.github.io"]);
    expect(await run("SEC-025", await context("Welcome to the project"))).toEqual([]);
  });
});
