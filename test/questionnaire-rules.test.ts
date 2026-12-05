import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scanWebsite } from "../src";
import type { Questionnaire } from "../src/types";
import { startServer } from "./helpers";

let site: Awaited<ReturnType<typeof startServer>>;
let policyText = "We explain how personal information is used. ".repeat(8);
let includeStatementLink = false;

beforeAll(async () => {
  site = await startServer((request, response) => {
    const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    if (pathname === "/robots.txt") {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    if (pathname === "/privacy-policy") {
      response.end(`<html><body>${policyText}</body></html>`);
      return;
    }
    if (pathname === "/modern-slavery") {
      response.end("<html><body>Modern Slavery Statement</body></html>");
      return;
    }
    response.end(`<html><head><title>Example Shop</title></head><body><header><a href="/">Home</a><a href="/contact-us">Contact us</a></header><main><h1>Thoughtful products for everyday life</h1><p>We design useful products and provide customer support, clear delivery information, and reliable service for shoppers throughout the year.</p></main><footer><a href="/privacy-policy">Privacy policy</a>${includeStatementLink ? '<a href="/modern-slavery">Modern Slavery Statement</a>' : ""}</footer></body></html>`);
  });
});

afterAll(async () => {
  await site?.close();
});

async function scan(questionnaire: Questionnaire) {
  return scanWebsite(site.url, {
    allowPrivateTargets: true,
    jurisdictions: ["UK"],
    packs: ["core"],
    questionnaire,
    timeoutMs: 20_000,
  });
}

describe("questionnaire-driven rules", () => {
  it("PRV-013 flags a missing overseas representative on a UK-facing scan", async () => {
    policyText = "We explain how personal information is used. ".repeat(8);
    const result = await scan({ basedIn: "US", sellsTo: ["UK"] });
    const issue = result.issues.find((candidate) => candidate.ruleId === "PRV-013");
    expect(result.summary.pagesScanned.some((page) => page.kinds.includes("privacy"))).toBe(true);
    expect(issue?.ruleId).toBe("PRV-013");
    expect(issue?.severity).toBe("low");
    expect(issue?.confidence).toBe(0.6);
  });

  it("PRV-013 accepts a named representative in the privacy policy", async () => {
    policyText = `${"Our representative in the UK can answer privacy questions. ".repeat(6)}`;
    const result = await scan({ basedIn: "US", sellsTo: ["UK"] });
    expect(result.issues.some((candidate) => candidate.ruleId === "PRV-013")).toBe(false);
  });

  it("EMP-003 flags a missing modern slavery statement for a large business", async () => {
    includeStatementLink = false;
    const result = await scan({ largeBusiness: true });
    const issue = result.issues.find((candidate) => candidate.ruleId === "EMP-003");
    expect(issue?.ruleId).toBe("EMP-003");
    expect(issue?.severity).toBe("medium");
    expect(issue?.confidence).toBe(0.8);
  });

  it("EMP-003 accepts a linked modern slavery statement", async () => {
    includeStatementLink = true;
    const result = await scan({ largeBusiness: true });
    expect(result.issues.some((candidate) => candidate.ruleId === "EMP-003")).toBe(false);
  });
});
