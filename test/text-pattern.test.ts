import { describe, expect, it } from "vitest";
import { confidenceLabel } from "../src/engine/confidence";
import { DETECTORS } from "../src/detectors";
import { RULES } from "../src/rules";
import type { PageKind } from "../src/engine/page";

const cases = [
  {
    id: "AI-006",
    kind: "home",
    positive: "Our assistant is 100% accurate.",
    negative: "Our assistant can make mistakes.",
    severity: "medium",
    confidence: 0.7,
    confidenceLabel: "likely",
    positiveName: "AI-006 flags an absolute accuracy claim",
    negativeName: "AI-006 ignores a qualified AI description",
  },
  {
    id: "CON-008",
    kind: "home",
    positive: "A processing fee is added at checkout.",
    negative: "Delivery and handling are included in the displayed price.",
    severity: "high",
    confidence: 0.7,
    confidenceLabel: "likely",
    positiveName: "CON-008 flags a fee added at checkout",
    negativeName: "CON-008 ignores a price with included fees",
  },
  {
    id: "CON-009",
    kind: "home",
    audience: "consumers",
    positive: "Prices are plus VAT.",
    negative: "VAT is included in the displayed prices.",
    severity: "medium",
    confidence: 0.7,
    confidenceLabel: "likely",
    positiveName: "CON-009 flags consumer prices shown plus VAT",
    negativeName: "CON-009 ignores consumer prices that include VAT",
  },
  {
    id: "CON-011",
    kind: "product",
    positive: "This item is popular. Only 3 left in stock.",
    negative: "Available in several colours and sizes.",
    severity: "medium",
    confidence: 0.7,
    confidenceLabel: "likely",
    positiveName: "CON-011 flags a scarcity claim",
    negativeName: "CON-011 ignores ordinary stock information",
  },
  {
    id: "CON-013",
    kind: "home",
    positive: "Our customer base is growing. Trusted by over 12,000 customers.",
    negative: "We welcome customers from around the world.",
    severity: "low",
    confidence: 0.5,
    confidenceLabel: "needs_review",
    positiveName: "CON-013 treats an unverifiable customer count as a review prompt",
    negativeName: "CON-013 ignores a non-numeric customer statement",
  },
  {
    id: "CON-016",
    kind: "home",
    positive: "Choose the discount. No thanks, I don't want to save money.",
    negative: "No thanks, maybe another time.",
    severity: "medium",
    confidence: 0.7,
    confidenceLabel: "likely",
    positiveName: "CON-016 flags confirmshaming wording",
    negativeName: "CON-016 ignores a neutral dismissal",
  },
  {
    id: "CON-018",
    kind: "checkout",
    positive: "Before you place an order, you must create an account before checkout.",
    negative: "Guest checkout is available; accounts are optional.",
    severity: "low",
    confidence: 0.7,
    confidenceLabel: "likely",
    positiveName: "CON-018 flags a required checkout account",
    negativeName: "CON-018 ignores optional account registration",
  },
  {
    id: "MKT-004",
    kind: "product",
    positive: "This product is clinically proven to reduce redness.",
    negative: "Designed for everyday skincare routines.",
    severity: "medium",
    confidence: 0.7,
    confidenceLabel: "likely",
    positiveName: "MKT-004 flags a clinical efficacy claim",
    negativeName: "MKT-004 ignores ordinary product copy",
  },
  {
    id: "IP-002",
    kind: "home",
    positive: "We are an official partner of Apple.",
    negative: "Our app is available for Apple devices.",
    severity: "low",
    confidence: 0.7,
    confidenceLabel: "needs_review",
    positiveName: "IP-002 flags an asserted brand partnership",
    negativeName: "IP-002 ignores a product compatibility statement",
  },
  {
    id: "PLT-002",
    kind: "product",
    positive: "The program offers guaranteed income.",
    negative: "Learn about the program and its eligibility requirements.",
    severity: "medium",
    confidence: 0.7,
    confidenceLabel: "needs_review",
    positiveName: "PLT-002 flags a guaranteed-income claim",
    negativeName: "PLT-002 ignores neutral program information",
  },
  {
    id: "EMP-001",
    kind: "careers",
    positive: "We are looking for young and energetic team members.",
    negative: "We welcome applicants at every stage of their career.",
    severity: "medium",
    confidence: 0.7,
    confidenceLabel: "needs_review",
    positiveName: "EMP-001 flags age-coded job wording",
    negativeName: "EMP-001 ignores inclusive job wording",
  },
] as const;

function context(text: string, kind: PageKind, audience?: string) {
  return {
    q: audience ? { audience } : {},
    allText: text.toLowerCase(),
    pages: [{ finalUrl: "https://shop.example/", text, kinds: [kind] }],
    signals: { commerce: true, publisher: false, b2b: false },
  } as never;
}

describe("text.pattern rules", () => {
  for (const testCase of cases) {
    const rule = RULES.find((candidate) => candidate.id === testCase.id)!;
    const detector = DETECTORS["text.pattern"];

    it(testCase.positiveName, async () => {
      const [result] = await detector(context(testCase.positive, testCase.kind, "audience" in testCase ? testCase.audience : undefined), rule);
      expect(result.ruleId).toBe(testCase.id);
      expect(result.severity ?? rule.severity).toBe(testCase.severity);
      expect(result.confidence ?? 0.8).toBe(testCase.confidence);
      expect(confidenceLabel({
        method: rule.detection.method,
        category: rule.category,
        detector: rule.detection.detector,
        confidence: result.confidence ?? 0.8,
      })).toBe(testCase.confidenceLabel);
    });

    it(testCase.negativeName, async () => {
      expect(await detector(context(testCase.negative, testCase.kind, "audience" in testCase ? testCase.audience : undefined), rule)).toEqual([]);
    });
  }

  it("CON-011 detects a scarcity claim at the start of a page", async () => {
    const selected = RULES.find((candidate) => candidate.id === "CON-011")!;
    const [result] = await DETECTORS["text.pattern"](context("Only 3 left in stock.", "product"), selected);
    expect(result?.ruleId).toBe("CON-011");
    expect(result?.severity ?? selected.severity).toBe("medium");
    expect(result?.confidence ?? 0.8).toBe(0.7);
    expect(confidenceLabel({
      method: selected.detection.method,
      category: selected.category,
      detector: selected.detection.detector,
      confidence: result?.confidence ?? 0.8,
    })).toBe("likely");
  });

  const pageStartCases = [
    { id: "CON-013", text: "Trusted by over 12,000 customers.", kind: "home", severity: "low", confidence: 0.5, confidenceLabel: "needs_review" },
    { id: "CON-016", text: "No thanks, I don't want to save money.", kind: "home", severity: "medium", confidence: 0.7, confidenceLabel: "likely" },
    { id: "CON-018", text: "You must create an account before checkout.", kind: "checkout", severity: "low", confidence: 0.7, confidenceLabel: "likely" },
    { id: "MKT-004", text: "Clinically proven to reduce redness.", kind: "product", severity: "medium", confidence: 0.7, confidenceLabel: "likely" },
    { id: "PLT-002", text: "Guaranteed income from this program.", kind: "product", severity: "medium", confidence: 0.7, confidenceLabel: "needs_review" },
  ] as const;

  for (const testCase of pageStartCases) {
    it(`${testCase.id} detects a claim at the start of a page`, async () => {
      const selected = RULES.find((candidate) => candidate.id === testCase.id)!;
      const [result] = await DETECTORS["text.pattern"](context(testCase.text, testCase.kind), selected);
      expect(result?.ruleId).toBe(testCase.id);
      expect(result?.severity ?? selected.severity).toBe(testCase.severity);
      const confidence = result?.confidence ?? 0.8;
      expect(confidence).toBe(testCase.confidence);
      expect(confidenceLabel({
        method: selected.detection.method,
        category: selected.category,
        detector: selected.detection.detector,
        confidence,
      })).toBe(testCase.confidenceLabel);
    });
  }
});
