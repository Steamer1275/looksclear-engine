import { performance } from "node:perf_hooks";
import { afterEach, describe, expect, it } from "vitest";
import { DETECTORS, RULES, scanWebsite } from "../src";
import type { Rule } from "../src/types";
import { parsePage } from "../src/engine/page";
import { HttpClient } from "../src/engine/net";
import { parseRobots } from "../src/engine/robots";
import type { ScanContext, Signals } from "../src/engine/context";
import { startServer } from "./helpers";

describe("detector throughput", () => {
  let close: (() => Promise<void>) | undefined;
  afterEach(async () => close?.());

  it("runs every built-in detector on a scanned 2.5 MB HTML fixture in under ten seconds", async () => {
    const body = `<!doctype html><html lang="en"><head><title>Large fixture</title></head><body><main>${"A synthetic product description with ordinary catalog text. ".repeat(42_000)}</main></body></html>`;
    const site = await startServer((request, response) => {
      response.writeHead(request.url === "/robots.txt" ? 404 : 200, { "content-type": request.url === "/robots.txt" ? "text/plain" : "text/html" });
      response.end(request.url === "/robots.txt" ? "" : body);
    });
    close = site.close;
    const scan = await scanWebsite(site.url, { allowPrivateTargets: true });
    expect(scan.summary.pagesScanned[0].status).toBe(200);

    const response = await new HttpClient({ allowPrivate: true }).get(site.url);
    if (!response) throw new Error("Large fixture could not be fetched");
    const home = parsePage(response, ["home"]);
    const target = new URL(site.url);
    const signals: Signals = {
      commerce: false,
      subscriptions: false,
      accounts: false,
      ai: false,
      ugc: false,
      kids: false,
      health: false,
      finance: false,
      careers: false,
      physicalGoods: false,
      ukBusiness: false,
      b2b: false,
      appLinks: [],
    };
    const context: ScanContext = {
      options: {
        url: site.url,
        questionnaire: {},
        jurisdictions: ["UK", "EU", "US"],
        mode: "passive",
        allowedPacks: ["core"],
        useBrowser: false,
        useAI: false,
        allowPrivateTargets: true,
      },
      q: {},
      target,
      origin: target.origin,
      hostname: target.hostname,
      domain: target.hostname,
      isLocal: true,
      http: new HttpClient({ allowPrivate: true }),
      robots: parseRobots(null),
      home,
      pages: [home],
      linkedKinds: new Map(),
      brokenLinks: [],
      tls: null,
      httpRedirect: { checked: false, redirectsToHttps: false, servesHttp: false },
      emailDns: null,
      assets: [],
      vendors: [],
      browser: null,
      consentStates: [],
      securityTxt: { checked: false, found: false },
      policies: {},
      policyAnalysis: null,
      allText: home.textLower,
      marketingText: home.textLower,
      signals,
      technologies: [],
      priorFindings: [],
      notes: [],
    };
    const started = performance.now();
    await Promise.all(Object.entries(DETECTORS).map(async ([name, detector]) => {
      const rule = RULES.find((item) => item.detection.detector === name) ?? ({
        ...RULES[0],
        id: `PERF-${name}`,
        detection: { method: "passive", detector: name },
      } satisfies Rule);
      await detector(context, rule);
    }));
    const durationMs = performance.now() - started;
    console.info(`All ${Object.keys(DETECTORS).length} detectors completed in ${durationMs.toFixed(1)}ms`);
    expect(durationMs).toBeLessThan(10_000);
  });
});
