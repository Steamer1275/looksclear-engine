import { describe, expect, it } from "vitest";
import { confidenceLabel } from "../src/engine/confidence";
import { parsePage } from "../src/engine/page";
import { DETECTORS } from "../src/detectors";
import { RULES } from "../src/rules";

function rule(id: string) {
  return RULES.find((candidate) => candidate.id === id)!;
}

async function run(id: string, context: unknown) {
  const selected = rule(id);
  return DETECTORS[selected.detection.detector](context as never, selected);
}

function pageContext(html: string, overrides: Record<string, unknown> = {}, kinds: string[] = ["home"]) {
  const url = "https://shop.example/";
  const page = parsePage({
    url,
    finalUrl: url,
    status: 200,
    headers: {},
    body: html,
    bytes: Buffer.byteLength(html),
    truncated: false,
    ttfbMs: 100,
    redirects: [],
    contentType: "text/html",
    setCookies: [],
  } as never, kinds as never);
  const text = page.text;
  const signals = {
    commerce: false, subscriptions: false, accounts: false, ai: false, ugc: false, kids: false,
    health: false, finance: false, careers: false, physicalGoods: false, ukBusiness: false,
    b2b: false, appLinks: [], publisher: false, publicSector: false, ...(overrides.signals as object ?? {}),
  };
  return {
    options: { jurisdictions: ["UK", "EU", "US"], mode: "passive" },
    q: {},
    target: new URL(url),
    origin: "https://shop.example",
    hostname: "shop.example",
    domain: "shop.example",
    isLocal: false,
    http: { get: async () => null },
    robots: {},
    home: page,
    pages: [page],
    linkedKinds: new Map(),
    brokenLinks: [],
    tls: null,
    httpRedirect: { checked: false, servesHttp: false, redirectsToHttps: true },
    emailDns: null,
    assets: [],
    vendors: [],
    browser: null,
    consentStates: [],
    securityTxt: { checked: true, found: true },
    policies: {},
    policyAnalysis: null,
    allText: text,
    marketingText: page.textLower,
    technologies: [],
    priorFindings: [],
    notes: [],
    ...overrides,
    signals,
  };
}

function expectFinding(
  id: string,
  findings: Awaited<ReturnType<typeof run>>,
  expected: { severity: string; confidence: number; confidenceLabel: string },
) {
  expect(findings).toHaveLength(1);
  const result = findings[0]!;
  const selected = rule(id);
  const confidence = result.confidence ?? 0.8;
  expect(result.ruleId).toBe(id);
  expect(result.severity ?? selected.severity).toBe(expected.severity);
  expect(confidence).toBe(expected.confidence);
  expect(confidenceLabel({
    method: selected.detection.method,
    category: selected.category,
    detector: selected.detection.detector,
    confidence,
  })).toBe(expected.confidenceLabel);
}

function expectRuleResult(
  id: string,
  findings: Awaited<ReturnType<typeof run>>,
  expected: { severity: string; confidence: number },
) {
  expect(findings).toHaveLength(1);
  expect(findings[0]?.ruleId).toBe(id);
  expect(findings[0]?.severity ?? rule(id).severity).toBe(expected.severity);
  expect(findings[0]?.confidence ?? 0.8).toBe(expected.confidence);
}

describe("privacy, marketing and security detector fixtures", () => {
  it("SEC-005 flags a confirmed missing HSTS header but accepts a preloaded host", async () => {
    const context = (hstsPreloaded: boolean) => ({
      target: new URL("https://www.example.org/"),
      isLocal: false,
      hstsPreloaded,
      home: { finalUrl: "https://www.example.org/", headers: {}, meta: {} },
    });
    expectFinding("SEC-005", await run("SEC-005", context(false)), {
      severity: "medium",
      confidence: 0.8,
      confidenceLabel: "proven",
    });
    expect(await run("SEC-005", context(true))).toEqual([]);
  });

  it("PRV-004 flags a real policy placeholder but not ordinary prose", async () => {
    const context = (text: string) => ({
      policies: { privacy: { url: "https://shop.example/privacy", text, textLower: text.toLowerCase() } },
      policyAnalysis: undefined,
    });
    expectFinding("PRV-004", await run("PRV-004", context("This policy is for [Your Company Name], which collects personal data.")), {
      severity: "medium",
      confidence: 0.9,
      confidenceLabel: "likely",
    });
    expect(await run("PRV-004", context("Do not incorporate Buffer in your company name or product name."))).toEqual([]);
  });

  it("PRV-004 detects a placeholder at the start of the policy", async () => {
    const context = {
      policies: {
        privacy: {
          url: "https://shop.example/privacy",
          text: "[Your Company Name] collects personal data.",
          textLower: "[your company name] collects personal data.",
        },
      },
      policyAnalysis: undefined,
    };
    expectFinding("PRV-004", await run("PRV-004", context), {
      severity: "medium",
      confidence: 0.9,
      confidenceLabel: "likely",
    });
  });

  it("MKT-001 flags a pre-ticked marketing box but not an organisation-name checkbox", async () => {
    const context = (label: string) => ({
      options: { jurisdictions: ["UK", "EU", "US"] },
      pages: [{
        finalUrl: "https://shop.example/",
        forms: [{
          text: "Subscribe to our newsletter. Unsubscribe any time.",
          html: "",
          fields: [
            { type: "email", name: "email", label: "Email" },
            { type: "checkbox", name: "newsletter", label, checked: true },
          ],
        }],
      }],
    });
    expectFinding("MKT-001", await run("MKT-001", context("Yes, send me the newsletter with offers")), {
      severity: "medium",
      confidence: 0.65,
      confidenceLabel: "likely",
    });
    expect(await run("MKT-001", context("Mozilla Foundation"))).toEqual([]);
  });

  it("PRV-006 prompts when a detected service is not described but accepts a named provider", async () => {
    const context = (text: string) => ({
      policies: { privacy: { url: "https://shop.example/privacy", text, textLower: text.toLowerCase() } },
      vendors: [{
        id: "shopify",
        name: "Shopify",
        category: "ecommerce",
        policyAliases: ["shopify"],
        evidence: ["https://cdn.shopify.com/store.js"],
      }],
    });
    expectFinding("PRV-006", await run("PRV-006", context("We value your privacy.")), {
      severity: "medium",
      confidence: 0.8,
      confidenceLabel: "likely",
    });
    expect(await run("PRV-006", context("Our store runs on Shopify."))).toEqual([]);
  });

  it("PRV-002 treats a legal hub as a review item but accepts a direct homepage link", async () => {
    const context = (links: { href: string; text: string }[]) => ({
      policies: { privacy: { url: "https://shop.example/legal/privacy-policy" } },
      home: { finalUrl: "https://shop.example/", links },
    });
    expectFinding("PRV-002", await run("PRV-002", context([{ href: "/legal", text: "Legal" }])), {
      severity: "low",
      confidence: 0.5,
      confidenceLabel: "needs_review",
    });
    expect(await run("PRV-002", context([{ href: "/privacy", text: "Privacy" }]))).toEqual([]);
  });

  it("SEC-013 treats a public Firebase config as a review prompt, not a high-confidence secret", async () => {
    const context = (html: string) => ({ pages: [{ finalUrl: "https://shop.example/", html }], assets: [] });
    const firebase = `<script>const config={apiKey:"AIza${"a".repeat(35)}",authDomain:"x.firebaseapp.com",projectId:"demo"}</script>`;
    expectFinding("SEC-013", await run("SEC-013", context(firebase)), {
      severity: "low",
      confidence: 0.5,
      confidenceLabel: "needs_review",
    });
    expect(await run("SEC-013", context("<script>const config={name:'web'}</script>"))).toEqual([]);
  });

  it("SEC-021 ignores a documented stack trace but detects an exposed error page", async () => {
    const context = (html: string, status = 200) => ({
      pages: [{ finalUrl: "https://shop.example/error", html, status }],
    });
    expect(await run("SEC-021", context("<pre><code>TypeError: x\n at Object.render (/app/src/index.js:10:5)</code></pre>"))).toEqual([]);
    expectFinding("SEC-021", await run("SEC-021", context(
      "<html><head><title>Unhandled Exception</title></head><body><p>Exception: boom</p><p>Stack trace:</p><p>at Foo.bar (Foo.java:12)</p></body></html>",
      500,
    )), {
      severity: "high",
      confidence: 0.85,
      confidenceLabel: "proven",
    });
  });

  it("PRV-011 and CKE-005 remain review prompts when the linked privacy policy cannot be read", async () => {
    const unreadPolicy = {
      signals: { accounts: true },
      linkedKinds: new Map([["privacy", { url: "https://shop.example/privacy", fromHome: true }]]),
      policies: {},
      pages: [],
      allText: "Welcome to our shop.",
      vendors: [{ id: "meta-pixel", name: "Meta Pixel", category: "advertising", policyAliases: ["meta"], evidence: ["https://connect.facebook.net/pixel.js"] }],
      home: { finalUrl: "https://shop.example/" },
    };
    const deletionAvailable = {
      ...unreadPolicy,
      linkedKinds: new Map([
        ["privacy", { url: "https://shop.example/privacy", fromHome: true }],
        ["deletion", { url: "https://shop.example/delete-account", fromHome: true }],
      ]),
    };
    const cookiePolicyAvailable = {
      ...unreadPolicy,
      policies: { cookies: { url: "https://shop.example/cookies", text: "Cookies", textLower: "cookies" } },
    };

    expectFinding("PRV-011", await run("PRV-011", unreadPolicy), {
      severity: "low",
      confidence: 0.4,
      confidenceLabel: "needs_review",
    });
    expect(await run("PRV-011", deletionAvailable)).toEqual([]);
    expectFinding("CKE-005", await run("CKE-005", unreadPolicy), {
      severity: "low",
      confidence: 0.4,
      confidenceLabel: "needs_review",
    });
    expect(await run("CKE-005", cookiePolicyAvailable)).toEqual([]);
  });

  it("PRV-005 reports missing policy elements from supplied analysis and accepts a complete analysis", async () => {
    const elements = Object.fromEntries([
      "dataCollected", "purposes", "lawfulBasis", "retention", "rights", "contact", "controllerIdentity",
      "internationalTransfers", "thirdParties", "complaintRight", "usRights",
    ].map((key) => [key, { present: true }]));
    const context = (present: boolean) => ({
      options: { jurisdictions: ["UK", "EU", "US"] },
      policies: { privacy: { url: "https://shop.example/privacy", text: "Privacy policy", textLower: "privacy policy" } },
      policyAnalysis: {
        source: "heuristic",
        elements: present ? elements : { ...elements, dataCollected: { present: false } },
        lastUpdated: null,
        isGenericTemplate: false,
        templateReasons: [],
        namedThirdParties: [],
      },
    });
    expectFinding("PRV-005", await run("PRV-005", context(false)), {
      severity: "low",
      confidence: 0.5,
      confidenceLabel: "needs_review",
    });
    expect(await run("PRV-005", context(true))).toEqual([]);
  });

  it("SEC-017, SEC-018 and SEC-019 distinguish absent email records from configured records", async () => {
    const emailContext = (emailDns: Record<string, unknown>) => ({
      isLocal: false,
      domain: "example.org",
      emailDns: { checked: true, hasMx: true, spfUnknown: false, dmarcUnknown: false, dkimSelectors: [], ...emailDns },
    });

    expectFinding("SEC-017", await run("SEC-017", emailContext({})), {
      severity: "medium",
      confidence: 0.9,
      confidenceLabel: "proven",
    });
    expect(await run("SEC-017", emailContext({ spf: "v=spf1 include:mail.example.org -all" }))).toEqual([]);

    expectFinding("SEC-018", await run("SEC-018", emailContext({})), {
      severity: "medium",
      confidence: 0.9,
      confidenceLabel: "proven",
    });
    expect(await run("SEC-018", emailContext({ dmarc: "v=DMARC1; p=quarantine", dmarcPolicy: "quarantine" }))).toEqual([]);

    expectFinding("SEC-019", await run("SEC-019", emailContext({})), {
      severity: "low",
      confidence: 0.4,
      confidenceLabel: "needs_review",
    });
    expect(await run("SEC-019", emailContext({ dkimSelectors: ["selector1"] }))).toEqual([]);
  });

  it("CON-017 flags a pre-ticked paid add-on but ignores an unchecked option", async () => {
    const context = (checked: boolean) => ({
      pages: [{
        finalUrl: "https://shop.example/checkout",
        forms: [{
          fields: [{ type: "checkbox", checked, label: "Add a warranty", name: "warranty" }],
        }],
      }],
    });
    expectFinding("CON-017", await run("CON-017", context(true)), {
      severity: "high",
      confidence: 0.8,
      confidenceLabel: "likely",
    });
    expect(await run("CON-017", context(false))).toEqual([]);
  });

  it("CON-019 flags missing delivery terms but accepts a shipping page", async () => {
    const context = (hasShipping: boolean) => ({
      signals: { physicalGoods: true },
      linkedKinds: hasShipping ? new Map([["shipping", { url: "https://shop.example/shipping", fromHome: true }]]) : new Map(),
      pages: [],
      allText: "Welcome to our shop.",
      home: { finalUrl: "https://shop.example/" },
    });
    expectFinding("CON-019", await run("CON-019", context(false)), {
      severity: "medium",
      confidence: 0.65,
      confidenceLabel: "likely",
    });
    expect(await run("CON-019", context(true))).toEqual([]);
  });

  it("CON-020 flags gift-card wording without expiry terms but accepts a clear no-expiry statement", async () => {
    const context = (text: string) => ({ marketingText: text, allText: text });
    expectFinding("CON-020", await run("CON-020", context("Our gift cards make a thoughtful present.")), {
      severity: "low",
      confidence: 0.55,
      confidenceLabel: "needs_review",
    });
    expect(await run("CON-020", context("Our gift cards never expire."))).toEqual([]);
  });

  it("CON-007 flags refund terms without a cancellation window but accepts a compliant window", async () => {
    const context = (text: string) => ({
      q: { audience: "consumers" },
      options: { jurisdictions: ["UK"] },
      policies: { refund: { url: "https://shop.example/returns", text } },
    });
    expectFinding("CON-007", await run("CON-007", context("All sales are final. No refunds are available.")), {
      severity: "medium",
      confidence: 0.55,
      confidenceLabel: "needs_review",
    });
    expect(await run("CON-007", context("Refunds are available within 30 days. You have 14 days to cancel."))).toEqual([]);
  });

  it("CON-010 flags false urgency but ignores ordinary promotion wording", async () => {
    const context = (text: string) => ({
      pages: [{ finalUrl: "https://shop.example/", text, html: "", kinds: ["home"] }],
    });
    expectFinding("CON-010", await run("CON-010", context("Our offer: Hurry! The sale ends tonight.")), {
      severity: "medium",
      confidence: 0.5,
      confidenceLabel: "needs_review",
    });
    expect(await run("CON-010", context("Our sale is available today."))).toEqual([]);
  });

  it("CON-012 flags unverified testimonials but accepts a review process disclosure", async () => {
    const page = {
      finalUrl: "https://shop.example/",
      text: "Loved by customers.",
      html: '<div class="testimonial">Loved by customers</div>',
      kinds: ["home"],
    };
    expectFinding("CON-012", await run("CON-012", { pages: [page], allText: page.text, vendors: [] }), {
      severity: "medium",
      confidence: 0.45,
      confidenceLabel: "needs_review",
    });
    expect(await run("CON-012", { pages: [page], allText: "Reviews are verified before publication.", vendors: [] })).toEqual([]);
  });

  const offlineCases: {
    id: string;
    name: string;
    positive: unknown;
    negative: unknown;
    severity: string;
    confidence: number;
  }[] = [
    {
      id: "PRV-003", name: "PRV-003 flags an undated policy and accepts a current update",
      positive: pageContext("", { policies: { privacy: { url: "https://shop.example/privacy", text: "Privacy policy", lastUpdated: null } } }),
      negative: pageContext("", { policies: { privacy: { url: "https://shop.example/privacy", text: "Privacy policy", lastUpdated: new Date() } } }),
      severity: "low", confidence: 0.45,
    },
    {
      id: "PRV-008", name: "PRV-008 flags an unnecessary birth-date field and accepts a minimal signup",
      positive: pageContext('<form><label>Email<input type="email" name="email"></label><label>Date of birth<input name="dob"></label></form>'),
      negative: pageContext('<form>Newsletter signup<label>Email<input type="email" name="email"></label></form>'),
      severity: "low", confidence: 0.6,
    },
    {
      id: "PRV-009", name: "PRV-009 flags a personal-data form without notice and accepts a nearby privacy notice",
      positive: pageContext('<form><label>Email<input type="email" name="email"></label></form>'),
      negative: pageContext('<a href="/privacy-policy">Privacy policy</a><form><label>Email<input type="email" name="email"></label></form>'),
      severity: "medium", confidence: 0.65,
    },
    {
      id: "PRV-010", name: "PRV-010 flags a sensitive health field without explicit consent",
      positive: pageContext('<form><label for="condition">Medical condition</label><input id="condition" name="condition"></form>'),
      negative: pageContext('<form>I explicitly consent to provide health information.<label for="condition">Medical condition</label><input id="condition" name="condition"></form>'),
      severity: "high", confidence: 0.7,
    },
    {
      id: "PRV-012", name: "PRV-012 flags a UK business policy without an ICO reference",
      positive: pageContext("", { signals: { ukBusiness: true }, policies: { privacy: { url: "https://shop.example/privacy" } } }),
      negative: pageContext("", { signals: { ukBusiness: true }, policies: { privacy: { url: "https://shop.example/privacy" } }, allText: "Registered with the ICO under reference ZB123456." }),
      severity: "low", confidence: 0.5,
    },
    {
      id: "CKE-004", name: "CKE-004 flags implied cookie consent but ignores terms consent",
      positive: pageContext("<p>By continuing to browse you agree to cookies and analytics tracking.</p>"),
      negative: pageContext("<p>By continuing to use this account you agree to our terms.</p>"),
      severity: "medium", confidence: 0.75,
    },
    {
      id: "CKE-006", name: "CKE-006 flags an undisclosed tracking vendor in the cookie policy",
      positive: pageContext("", {
        policies: { cookies: { url: "https://shop.example/cookies", textLower: "We use cookies to improve the website." } },
        vendors: [{ id: "meta-pixel", name: "Meta Pixel", category: "advertising", policyAliases: ["meta"], evidence: ["https://connect.facebook.net/pixel.js"] }],
      }),
      negative: pageContext("", {
        policies: { cookies: { url: "https://shop.example/cookies", textLower: "we use the meta pixel for advertising." } },
        vendors: [{ id: "meta-pixel", name: "Meta Pixel", category: "advertising", policyAliases: ["meta"], evidence: ["https://connect.facebook.net/pixel.js"] }],
      }),
      severity: "medium", confidence: 0.75,
    },
    {
      id: "CKE-007", name: "CKE-007 flags session replay on a form page",
      positive: pageContext('<form><label>Email<input type="email" name="email"></label></form>', {
        vendors: [{ id: "hotjar", name: "Hotjar", category: "session_replay", policyAliases: ["hotjar"], evidence: ["https://static.hotjar.com/hotjar.js"] }],
      }),
      negative: pageContext('<form><label>Email<input type="email" name="email"></label></form>'),
      severity: "high", confidence: 0.9,
    },
    {
      id: "CKE-009", name: "CKE-009 flags canvas fingerprinting code and accepts ordinary analytics code",
      positive: pageContext("", { assets: [{ kind: "js", url: "https://shop.example/app.js", content: "canvas.toDataURL(); fingerprint x64hash" }] }),
      negative: pageContext("", { assets: [{ kind: "js", url: "https://shop.example/app.js", content: "console.log('analytics page view')" }] }),
      severity: "high", confidence: 0.7,
    },
    {
      id: "AI-001", name: "AI-001 flags undisclosed questionnaire-reported AI use",
      positive: pageContext("<p>Personalised recommendations are available.</p>", { q: { usesAI: true } }),
      negative: pageContext("<p>We use AI to provide personalised recommendations.</p>", { q: { usesAI: true } }),
      severity: "medium", confidence: 0.75,
    },
    {
      id: "AI-004", name: "AI-004 flags unlabelled generated media and accepts a disclosure",
      positive: pageContext('<img src="https://cdn.example.test/ai-generated/hero.webp" alt="Hero image">'),
      negative: pageContext('<img src="https://cdn.example.test/ai-generated/hero.webp" alt="AI-generated illustration">', { allText: "This is an AI-generated illustration." }),
      severity: "low", confidence: 0.5,
    },
    {
      id: "AI-005", name: "AI-005 flags an AI vendor absent from the privacy policy",
      positive: pageContext("", {
        policies: { privacy: { url: "https://shop.example/privacy", textLower: "We process data to provide our service." } },
        vendors: [{ id: "openai", name: "OpenAI", category: "ai", policyAliases: ["openai"], evidence: ["https://api.openai.com"] }],
      }),
      negative: pageContext("", {
        policies: { privacy: { url: "https://shop.example/privacy", textLower: "we share data with openai." } },
        vendors: [{ id: "openai", name: "OpenAI", category: "ai", policyAliases: ["openai"], evidence: ["https://api.openai.com"] }],
      }),
      severity: "high", confidence: 0.8,
    },
    {
      id: "AI-007", name: "AI-007 flags an automated decision without human review",
      positive: pageContext("<p>Decisions are made automatically.</p>", { q: { automatedDecisions: true } }),
      negative: pageContext("<p>Decisions are made automatically and are available for human review.</p>", { q: { automatedDecisions: true } }),
      severity: "medium", confidence: 0.55,
    },
    {
      id: "CON-002", name: "CON-002 flags missing UK company particulars and accepts registration details",
      positive: pageContext("<p>Example Ltd sells household goods.</p>", { q: { basedIn: "UK" }, signals: { ukBusiness: true } }),
      negative: pageContext("<p>Example Ltd company registration number 12345678. Registered office address: 1 High Street, London.</p>", { q: { basedIn: "UK" }, signals: { ukBusiness: true } }),
      severity: "medium", confidence: 0.5,
    },
    {
      id: "CON-003", name: "CON-003 flags a VAT mention without a number and accepts a registration number",
      positive: pageContext("<p>Prices include VAT.</p>"),
      negative: pageContext("<p>VAT registration number GB123456789.</p>"),
      severity: "low", confidence: 0.5,
    },
    {
      id: "CON-005", name: "CON-005 flags an unfair refund term and accepts a statutory-rights disclosure",
      positive: pageContext("", { policies: { terms: { url: "https://shop.example/terms", text: "All sales are final." } } }),
      negative: pageContext("", { policies: { terms: { url: "https://shop.example/terms", text: "Customers retain their statutory rights." } } }),
      severity: "high", confidence: 0.7,
    },
    {
      id: "CON-006", name: "CON-006 flags missing refund terms for a shop and accepts a refund policy",
      positive: pageContext("<p>Shop online.</p>", { signals: { commerce: true }, q: { takesPayments: true } }),
      negative: pageContext("<p>Shop online.</p>", { signals: { commerce: true }, q: { takesPayments: true }, policies: { refund: { url: "https://shop.example/returns", text: "Refunds within 30 days." } } }),
      severity: "high", confidence: 0.75,
    },
    {
      id: "SEC-003", name: "SEC-003 flags active mixed content and accepts HTTPS scripts",
      positive: pageContext('<script src="http://cdn.example.test/app.js"></script>'),
      negative: pageContext('<script src="https://cdn.example.test/app.js"></script>'),
      severity: "medium", confidence: 0.85,
    },
    {
      id: "SEC-011", name: "SEC-011 flags a publicly served source map",
      positive: pageContext("", { assets: [{ kind: "map", status: 200, url: "https://shop.example/app.js.map", content: "{}" }] }),
      negative: pageContext("", { assets: [{ kind: "map", status: 404, url: "https://shop.example/app.js.map", content: "" }] }),
      severity: "low", confidence: 0.9,
    },
    {
      id: "SEC-012", name: "SEC-012 flags a referenced public bucket address",
      positive: pageContext('<img src="https://fixture.s3.amazonaws.com/assets/logo.png">'),
      negative: pageContext('<img src="/assets/logo.png">'),
      severity: "low", confidence: 0.45,
    },
    {
      id: "SEC-015", name: "SEC-015 flags a versioned server header and accepts a generic header",
      positive: pageContext("", { home: { ...pageContext("").home, headers: { server: "nginx/1.25.0" } } }),
      negative: pageContext("", { home: { ...pageContext("").home, headers: { server: "nginx" } } }),
      severity: "low", confidence: 0.9,
    },
    {
      id: "SEC-016", name: "SEC-016 flags missing security.txt and accepts a present file",
      positive: pageContext("", { securityTxt: { checked: true, found: false } }),
      negative: pageContext("", { securityTxt: { checked: true, found: true } }),
      severity: "low", confidence: 0.9,
    },
    {
      id: "ACC-007", name: "ACC-007 flags a video without captions and accepts a captions track",
      positive: pageContext('<video controls src="/demo.mp4"></video>'),
      negative: pageContext('<video controls src="/demo.mp4"><track kind="captions" src="/captions.vtt"></video>'),
      severity: "medium", confidence: 0.7,
    },
    {
      id: "ACC-008", name: "ACC-008 flags autoplay with sound and accepts muted autoplay",
      positive: pageContext('<video autoplay src="/demo.mp4"></video>'),
      negative: pageContext('<video autoplay muted src="/demo.mp4"></video>'),
      severity: "medium", confidence: 0.85,
    },
    {
      id: "ACC-013", name: "ACC-013 flags disabled viewport zoom and accepts scalable viewport settings",
      positive: pageContext('<meta name="viewport" content="width=device-width,user-scalable=no">'),
      negative: pageContext('<meta name="viewport" content="width=device-width,initial-scale=1">'),
      severity: "medium", confidence: 0.95,
    },
    {
      id: "ACC-014", name: "ACC-014 flags an own-site PDF and ignores an external PDF",
      positive: pageContext('<a href="/reports/accessibility.pdf">Accessibility report</a>'),
      negative: pageContext('<a href="https://docs.example.test/accessibility.pdf">Accessibility report</a>'),
      severity: "low", confidence: 0.5,
    },
    {
      id: "OPS-003", name: "OPS-003 flags a slow TTFB and accepts a fast response",
      positive: pageContext("", { home: { ...pageContext("").home, ttfbMs: 2200 } }),
      negative: pageContext("", { home: { ...pageContext("").home, ttfbMs: 500 } }),
      severity: "low", confidence: 0.6,
    },
    {
      id: "OPS-005", name: "OPS-005 flags a failed homepage response and accepts HTTP 200",
      positive: pageContext("", { home: { ...pageContext("").home, status: 500 } }),
      negative: pageContext("", { home: { ...pageContext("").home, status: 200 } }),
      severity: "high", confidence: 0.95,
    },
    {
      id: "CON-014", name: "CON-014 flags subscription terms missing renewal and cancellation details",
      positive: pageContext("", { signals: { subscriptions: true }, q: { audience: "consumers" } }),
      negative: pageContext("", { signals: { subscriptions: true }, q: { audience: "consumers" }, marketingText: "Subscription renews monthly. Cancel anytime online." }),
      severity: "medium", confidence: 0.45,
    },
    {
      id: "CON-015", name: "CON-015 flags a free trial without charge or reminder terms",
      positive: pageContext("<p>Try free for 14 days.</p>"),
      negative: pageContext("<p>Try free for 14 days. We will email you before the trial ends.</p>"),
      severity: "medium", confidence: 0.6,
    },
    {
      id: "MKT-002", name: "MKT-002 flags text-message signup without consent wording",
      positive: pageContext('<form>Get SMS updates<label>Phone<input type="tel" name="phone"></label></form>'),
      negative: pageContext('<form>Get SMS updates. Reply STOP to opt out. Msg &amp; data rates may apply.<label>Phone<input type="tel" name="phone"></label></form>'),
      severity: "high", confidence: 0.7,
    },
    {
      id: "MKT-003", name: "MKT-003 flags an affiliate link without disclosure",
      positive: pageContext('<a href="https://www.amazon.com/item?tag=sample-20">View product</a>'),
      negative: pageContext('<p>We may earn a commission from qualifying purchases.</p><a href="https://www.amazon.com/item?tag=sample-20">View product</a>'),
      severity: "medium", confidence: 0.8,
    },
    {
      id: "MKT-005", name: "MKT-005 flags an unsupported environmental claim and accepts certification",
      positive: pageContext("<p>This is a 100% sustainable product.</p>"),
      negative: pageContext("<p>This product is independently certified and audited.</p>"),
      severity: "low", confidence: 0.45,
    },
    {
      id: "ACC-005", name: "ACC-005 flags a page without a main landmark or skip link",
      positive: pageContext("<p>Welcome to our store.</p>"),
      negative: pageContext('<a href="#main">Skip to content</a><main id="main">Welcome.</main>'),
      severity: "low", confidence: 0.85,
    },
    {
      id: "ACC-006", name: "ACC-006 flags removed keyboard focus and accepts visible focus styling",
      positive: pageContext("<style>button:focus{outline:none}</style><button>Continue</button>"),
      negative: pageContext("<style>button:focus{outline:2px solid black}</style><button>Continue</button>"),
      severity: "medium", confidence: 0.6,
    },
    {
      id: "ACC-010", name: "ACC-010 flags a CAPTCHA vendor and ignores a site without CAPTCHA",
      positive: pageContext('<script src="https://www.google.com/recaptcha/api.js?render=explicit"></script>', { vendors: [{ id: "recaptcha", name: "reCAPTCHA", category: "captcha", policyAliases: ["recaptcha"], evidence: ["https://www.google.com/recaptcha/api.js"] }] }),
      negative: pageContext("<p>No CAPTCHA is used.</p>"),
      severity: "low", confidence: 0.6,
    },
    {
      id: "ACC-012", name: "ACC-012 flags an unnamed control and accepts labelled controls",
      positive: pageContext("<button></button><a href='/next'></a>"),
      negative: pageContext('<button aria-label="Open menu"></button><a href="/next">Next</a>'),
      severity: "medium", confidence: 0.8,
    },
    {
      id: "KID-001", name: "KID-001 flags child-directed copy without age safeguards",
      positive: pageContext("<p>Games for kids ages 5 to 9. Children's stories and learning.</p>"),
      negative: pageContext("<p>Games for kids ages 5 to 9. Children's stories and learning. Verify your age before continuing.</p>"),
      severity: "high", confidence: 0.6,
    },
    {
      id: "KID-002", name: "KID-002 flags child-directed signup without parental consent",
      positive: pageContext('<form><label>Email<input type="email" name="email"></label></form>', { q: { servesUnder18: true } }),
      negative: pageContext('<form>Parental consent is required.<label>Email<input type="email" name="email"></label></form>', { q: { servesUnder18: true } }),
      severity: "critical", confidence: 0.6,
    },
    {
      id: "KID-003", name: "KID-003 flags age-restricted goods without an age gate",
      positive: pageContext("<p>Vapes, alcohol, and CBD products.</p>", { signals: { commerce: true } }),
      negative: pageContext("<p>Vapes, alcohol, and CBD products. Verify your age and 18+ required.</p>", { signals: { commerce: true } }),
      severity: "high", confidence: 0.6,
    },
    {
      id: "KID-004", name: "KID-004 flags user content without reporting or moderation guidance",
      positive: pageContext("<p>Members can post comments and upload content.</p>", { signals: { ugc: true } }),
      negative: pageContext("<p>Members can post comments. Report content that breaks our community guidelines.</p>", { signals: { ugc: true } }),
      severity: "high", confidence: 0.6,
    },
    {
      id: "UGC-001", name: "UGC-001 flags a community feature without content policy",
      positive: pageContext("<p>Members can post comments.</p>", { signals: { ugc: true } }),
      negative: pageContext("<p>Members can post comments under our community guidelines.</p>", { signals: { ugc: true } }),
      severity: "medium", confidence: 0.65,
    },
    {
      id: "UGC-002", name: "UGC-002 flags US user content without a copyright complaint process",
      positive: pageContext("<p>Members can share artwork and comments.</p>", { signals: { ugc: true } }),
      negative: pageContext("<p>Submit DMCA copyright complaints to our agent.</p>", { signals: { ugc: true } }),
      severity: "medium", confidence: 0.6,
    },
    {
      id: "SEC-002", name: "SEC-002 flags plain HTTP and accepts HTTPS",
      positive: pageContext("", { target: new URL("http://shop.example/"), home: { ...pageContext("").home, finalUrl: "http://shop.example/" } }),
      negative: pageContext(""),
      severity: "high", confidence: 0.9,
    },
    {
      id: "SEC-009", name: "SEC-009 flags a known example AWS key pattern but ignores ordinary code",
      positive: pageContext("<script>const key = 'AKIAIOSFODNN7EXAMPLE';</script>"),
      negative: pageContext("<script>const key = 'public-demo-value';</script>"),
      severity: "high", confidence: 0.9,
    },
    {
      id: "SEC-010", name: "SEC-010 flags a linked exposed environment file when returned",
      positive: pageContext('<a href="/.env">Configuration</a>', { http: { get: async () => ({ status: 200, body: "PUBLIC_SETTING=enabled", contentType: "text/plain" }) } }),
      negative: pageContext('<a href="/.env">Configuration</a>', { http: { get: async () => ({ status: 404, body: "not found", contentType: "text/plain" }) } }),
      severity: "critical", confidence: 0.9,
    },
    {
      id: "SEC-020", name: "SEC-020 flags a session cookie without security flags and accepts a hardened cookie",
      positive: pageContext("", { pages: [{ ...pageContext("").home, setCookies: ["session=abc; Path=/"] }] }),
      negative: pageContext("", { pages: [{ ...pageContext("").home, setCookies: ["session=abc; Path=/; Secure; HttpOnly; SameSite=Lax"] }] }),
      severity: "low", confidence: 0.8,
    },
    {
      id: "SEC-022", name: "SEC-022 flags a public CDN script without SRI and accepts integrity metadata",
      positive: pageContext('<script src="https://cdnjs.cloudflare.com/ajax/libs/example/1.0.0/example.js"></script>'),
      negative: pageContext('<script src="https://cdnjs.cloudflare.com/ajax/libs/example/1.0.0/example.js" integrity="sha384-demo" crossorigin="anonymous"></script>'),
      severity: "low", confidence: 0.9,
    },
    {
      id: "SEC-023", name: "SEC-023 flags a script from a known compromised CDN",
      positive: pageContext('<script src="https://polyfill.io/v3/polyfill.min.js"></script>'),
      negative: pageContext('<script src="https://cdn.example.test/app.js"></script>'),
      severity: "critical", confidence: 0.95,
    },
    {
      id: "SEC-024", name: "SEC-024 flags an unsigned JWT but accepts an ordinary public page",
      positive: pageContext("<script>const token='eyJhbGciOiJub25lIn0.eyJzdWIiOiJ0ZXN0In0.'</script>"),
      negative: pageContext("<p>Public product information.</p>"),
      severity: "critical", confidence: 0.9,
    },
    {
      id: "SEC-027", name: "SEC-027 flags a full external redirect URL and accepts a same-site path",
      positive: pageContext('<a href="/redirect?next=https%3A%2F%2Foutside.example%2F">Continue</a>'),
      negative: pageContext('<a href="/redirect?next=%2Faccount">Continue</a>'),
      severity: "low", confidence: 0.5,
    },
    {
      id: "SEC-028", name: "SEC-028 flags phone verification without bot protection",
      positive: pageContext('<form>We will text you a verification code.<label>Phone<input type="tel" name="phone"></label></form>'),
      negative: pageContext('<form>We will text you a verification code.<label>Phone<input type="tel" name="phone"></label><div class="h-captcha"></div></form>', { vendors: [{ id: "hcaptcha", name: "hCaptcha", category: "captcha", policyAliases: ["hcaptcha"], evidence: [] }] }),
      severity: "medium", confidence: 0.55,
    },
    {
      id: "PAY-001", name: "PAY-001 flags direct card-number collection",
      positive: pageContext('<form><label>Card number<input name="card_number"></label></form>'),
      negative: pageContext('<form><label>Email<input type="email" name="email"></label></form>'),
      severity: "critical", confidence: 0.8,
    },
    {
      id: "PAY-002", name: "PAY-002 flags a payment provider alongside restricted product copy",
      positive: pageContext("<p>Shop our CBD products.</p>", { vendors: [{ id: "stripe", name: "Stripe", category: "payments", policyAliases: [], evidence: [] }] }),
      negative: pageContext("<p>Shop our household products.</p>", { vendors: [{ id: "stripe", name: "Stripe", category: "payments", policyAliases: [], evidence: [] }] }),
      severity: "medium", confidence: 0.5,
    },
    {
      id: "PAY-003", name: "PAY-003 flags investment claims without risk wording",
      positive: pageContext("<p>Buy bitcoin and earn guaranteed returns.</p>"),
      negative: pageContext("<p>Buy bitcoin and earn guaranteed returns. Capital is at risk.</p>"),
      severity: "high", confidence: 0.65,
    },
    {
      id: "PAY-004", name: "PAY-004 flags BNPL messaging without credit information",
      positive: pageContext("<p>Buy now, pay later.</p>"),
      negative: pageContext("<p>Buy now, pay later. Credit subject to status. 18+.</p>"),
      severity: "medium", confidence: 0.55,
    },
    {
      id: "PAY-005", name: "PAY-005 flags paid prize-draw entry without a free route",
      positive: pageContext("<p>Prize draw tickets cost $5 per entry.</p>"),
      negative: pageContext("<p>Prize draw tickets cost $5 per entry. Free entry route available.</p>"),
      severity: "high", confidence: 0.7,
    },
    {
      id: "HLT-001", name: "HLT-001 flags a medical claim made for a supplement",
      positive: pageContext("<p>Our supplement cures diabetes.</p>"),
      negative: pageContext("<p>Our supplement supports a balanced lifestyle.</p>"),
      severity: "high", confidence: 0.65,
    },
    {
      id: "HLT-002", name: "HLT-002 flags health-data collection without explicit consent",
      positive: pageContext('<form><label>Medical condition<input name="condition"></label></form>'),
      negative: pageContext('<form>I consent to the processing of health information.<label>Medical condition<input name="condition"></label></form>'),
      severity: "high", confidence: 0.6,
    },
    {
      id: "HLT-003", name: "HLT-003 flags a telehealth feature without a medical disclaimer",
      positive: pageContext("<p>Book an online consultation with our doctor.</p>"),
      negative: pageContext("<p>Book an online consultation with our doctor. This is not medical advice. In an emergency call 999.</p>"),
      severity: "high", confidence: 0.6,
    },
    {
      id: "IP-001", name: "IP-001 flags an image served from a stock-library host",
      positive: pageContext('<img src="https://images.istockphoto.com/photo/demo.jpg">'),
      negative: pageContext('<img src="https://cdn.example.test/photo.jpg">'),
      severity: "low", confidence: 0.7,
    },
    {
      id: "IP-003", name: "IP-003 flags a self-hosted commercial font declaration",
      positive: pageContext('<style>@font-face{font-family:"Gotham";src:url("/fonts/gotham.woff2")}</style>'),
      negative: pageContext('<style>@font-face{font-family:"Inter";src:url("/fonts/inter.woff2")}</style>'),
      severity: "low", confidence: 0.5,
    },
    {
      id: "IP-004", name: "IP-004 flags a brand-containing domain but ignores a neutral domain",
      positive: pageContext("", { hostname: "nike-shop.com", domain: "nike-shop.com" }),
      negative: pageContext(""),
      severity: "medium", confidence: 0.5,
    },
    {
      id: "PLT-001", name: "PLT-001 flags an app link without policy and deletion information",
      positive: pageContext("", { signals: { appLinks: ["https://apps.apple.com/app/example/id123456"] } }),
      negative: pageContext("<p>Delete your account at any time.</p>", { signals: { appLinks: ["https://apps.apple.com/app/example/id123456"] }, policies: { privacy: { url: "https://shop.example/privacy" } } }),
      severity: "high", confidence: 0.75,
    },
    {
      id: "EMP-002", name: "EMP-002 flags a job listing without pay information",
      positive: pageContext("<p>Job description. Responsibilities and requirements. Apply now.</p>", {}, ["careers"]),
      negative: pageContext("<p>Job description. Responsibilities and requirements. Salary: £45,000.</p>", {}, ["careers"]),
      severity: "low", confidence: 0.4,
    },
    {
      id: "OPS-001", name: "OPS-001 flags broken policy links and accepts healthy pages",
      positive: pageContext("", { brokenLinks: [{ url: "https://shop.example/privacy", kind: "privacy", status: 404 }] }),
      negative: pageContext(""),
      severity: "medium", confidence: 0.95,
    },
  ];

  for (const testCase of offlineCases) {
    it(testCase.name, async () => {
      expectRuleResult(testCase.id, await run(testCase.id, testCase.positive), {
        severity: testCase.severity,
        confidence: testCase.confidence,
      });
      expect(await run(testCase.id, testCase.negative)).toEqual([]);
    });
  }
});
