import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PolicyDoc } from "../src/engine/context";

const { parse } = vi.hoisted(() => ({ parse: vi.fn() }));

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    static APIError = class extends Error {};
    beta = { messages: { parse } };
  },
}));

vi.mock("@anthropic-ai/sdk/helpers/beta/zod", () => ({
  betaZodOutputFormat: () => ({}),
}));

import { analysePolicyWithAI } from "../src/ai/policy";

const doc: PolicyDoc = {
  url: "https://example.test/privacy",
  text: "A short policy.",
  textLower: "a short policy.",
  lastUpdated: null,
};

function validResponse() {
  const names = [
    "dataCollected",
    "purposes",
    "lawfulBasis",
    "retention",
    "rights",
    "contact",
    "controllerIdentity",
    "internationalTransfers",
    "thirdParties",
    "complaintRight",
    "usRights",
  ];
  return {
    stop_reason: "end_turn",
    parsed_output: {
      elements: Object.fromEntries(names.map((name) => [name, { present: true, quote: null }])),
      lastUpdated: null,
      isGenericTemplate: false,
      templateReasons: [],
      namedThirdParties: [],
    },
  };
}

describe("AI model selection", () => {
  beforeEach(() => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("LOOKSCLEAR_AI_MODEL", "environment-model");
    parse.mockReset().mockResolvedValue(validResponse());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses the explicit option before the environment override and default", async () => {
    await analysePolicyWithAI(doc, "option-model");
    await analysePolicyWithAI(doc);
    delete process.env.LOOKSCLEAR_AI_MODEL;
    await analysePolicyWithAI(doc);

    const models = parse.mock.calls.map((call) => (call[0] as { model: string }).model);
    expect(models).toEqual(["option-model", "environment-model", "claude-opus-5-5"]);
  });
});
