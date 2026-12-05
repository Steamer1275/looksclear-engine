import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import type { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { PolicyAnalysis, PolicyDoc } from "../engine/context";

export const AI_MODEL = "claude-opus-5-5";
const MAX_POLICY_CHARS = 300_000;

const Element = z.object({ present: z.boolean(), quote: z.string().nullable() });
const PolicySchema = z.object({
  elements: z.object({
    dataCollected: Element,
    purposes: Element,
    lawfulBasis: Element,
    retention: Element,
    rights: Element,
    contact: Element,
    controllerIdentity: Element,
    internationalTransfers: Element,
    thirdParties: Element,
    complaintRight: Element,
    usRights: Element,
  }),
  lastUpdated: z.string().nullable(),
  isGenericTemplate: z.boolean(),
  templateReasons: z.array(z.string()),
  namedThirdParties: z.array(z.string()),
});

import { POLICY_READER_PROMPT } from "./policy-prompt";

function loadPrompt(): string {
  return POLICY_READER_PROMPT;
}

export function aiAvailable(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

/** Ask Claude to read a privacy policy and return structured findings. Returns null on any failure. */
export async function analysePolicyWithAI(doc: PolicyDoc, aiModel?: string): Promise<PolicyAnalysis | null> {
  if (!aiAvailable()) return null;
  if (doc.text.length > MAX_POLICY_CHARS) return null; // too long to send whole; use heuristics rather than truncate
  let AnthropicClient: typeof Anthropic;
  let outputFormat: typeof betaZodOutputFormat;
  try {
    const sdk = await import("@anthropic-ai/sdk");
    const zodHelper = await import("@anthropic-ai/sdk/helpers/beta/zod");
    AnthropicClient = sdk.default;
    outputFormat = zodHelper.betaZodOutputFormat;
  } catch {
    return null;
  }
  const client = new AnthropicClient();
  try {
    const response = await client.beta.messages.parse({
      model: aiModel ?? process.env.LOOKSCLEAR_AI_MODEL ?? AI_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: outputFormat(PolicySchema) },
      system: loadPrompt(),
      messages: [{ role: "user", content: `Privacy policy URL: ${doc.url}\n\n<policy_text>\n${doc.text}\n</policy_text>` }],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) return null;
    const out = response.parsed_output;
    return {
      source: "ai",
      elements: Object.fromEntries(Object.entries(out.elements).map(([k, v]) => [k, { present: v.present, quote: v.quote ?? undefined }])),
      lastUpdated: out.lastUpdated,
      isGenericTemplate: out.isGenericTemplate,
      templateReasons: out.templateReasons,
      namedThirdParties: out.namedThirdParties,
    };
  } catch (err) {
    if (err instanceof AnthropicClient.APIError) {
      console.warn(`[looksclear] policy AI read failed (${err.status}); falling back to heuristics`);
    } else {
      console.warn("[looksclear] policy AI read failed; falling back to heuristics");
    }
    return null;
  }
}

/** Keyword heuristics used when no AI key is configured or the AI call fails. */
export function analysePolicyHeuristic(doc: PolicyDoc): PolicyAnalysis {
  const t = doc.textLower;
  const has = (re: RegExp) => ({ present: re.test(t) });
  return {
    source: "heuristic",
    elements: {
      dataCollected: has(/(we (may )?collect|collects?|information (we|that we) (collect|hold|receive)|data (we|that we) (collect|hold|receive)|personal (data|information) (we|that we) (collect|process|hold)|categories of (personal )?(data|information)|types of (data|information)|information (you|that you) (give|provide)|data (you|that you) (give|provide))/),
      purposes: has(/(how we use|why we (collect|use|process)|purposes?|we use (your|this|the|personal) |use (of )?your (personal )?(data|information))/),
      lawfulBasis: has(/(lawful basis|legal basis|legal grounds|legitimate interests?|performance of (a|the) contract|legal obligation)/),
      retention: has(/(retain|retention|how long|keep (your|personal|this|the) (data|information)|stored for|for as long as|delete (it|your data|them) after)/),
      rights: has(/(your rights|right (to|of) (access|erasure|rectif|object|portability|delete|restrict|know|correct)|data subject rights|subject access)/),
      contact: { present: /contact us|email us|@[a-z0-9.-]+\.[a-z]{2,}|write to us|data protection officer|dpo/.test(t) },
      controllerIdentity: has(/(data controller|the controller|controller (is|of)|operated by|(ltd|limited|inc|llc|gmbh|plc)\b)/),
      internationalTransfers: has(/(international transfer|transfer(red|s)? (outside|to countries|to the (us|united states)|abroad)|standard contractual clauses|adequacy (decision|regulations)|idta|international data transfer agreement|data privacy framework)/),
      thirdParties: has(/(third[- ]part(y|ies)|processors?|service providers?|sub-?processors?|share (your|personal|this) (data|information) with|recipients)/),
      complaintRight: has(/(complain|lodge a complaint|supervisory authority|information commissioner|\bico\b)/),
      usRights: has(/(right to know|right to delete|right to correct|do not sell|opt[- ]out of (the )?(sale|sharing)|california (residents|consumer)|ccpa|cpra)/),
    },
    lastUpdated: doc.lastUpdated ? doc.lastUpdated.toISOString().slice(0, 10) : null,
    isGenericTemplate: false,
    templateReasons: [],
    namedThirdParties: [],
  };
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** Find a "last updated" style date in policy text. */
export function findPolicyDate(text: string): Date | null {
  const lower = text.toLowerCase();
  // Every label counts, not just the first: GOV.UK says "the 'last updated' date at the bottom" before the real date.
  const labelled = [...lower.matchAll(/(last (updated|modified|revised|reviewed)|effective( date| from| as of)?|updated( on)?|revised( on)?|version date|date of last revision)\s*[:\-–—]?\s*(on\s+)?([^\n]{0,40})/g)].slice(0, 20);
  const m = labelled.length > 0;
  const candidates = [...labelled.map((x) => x[7]), lower.slice(0, 600)];
  for (const c of candidates) {
    if (!c) continue;
    const iso = c.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
    if (iso) return new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3]));
    const dmy = c.match(/\b(\d{1,2})(st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s*,?\s*(20\d{2})\b/);
    if (dmy) return new Date(Date.UTC(+dmy[4], MONTHS.indexOf(dmy[3]), +dmy[1]));
    const mdy = c.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(st|nd|rd|th)?,?\s+(20\d{2})\b/);
    if (mdy) return new Date(Date.UTC(+mdy[4], MONTHS.indexOf(mdy[1]), +mdy[2]));
    const my = c.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(20\d{2})\b/);
    if (my) return new Date(Date.UTC(+my[2], MONTHS.indexOf(my[1]), 1));
    const slash = c.match(/\b(\d{1,2})[/.](\d{1,2})[/.](20\d{2})\b/);
    if (slash && m) {
      const a = +slash[1];
      const b = +slash[2];
      // Prefer day/month (UK/EU) unless impossible.
      const [day, month] = a > 12 ? [a, b] : b > 12 ? [b, a] : [a, b];
      return new Date(Date.UTC(+slash[3], month - 1, day));
    }
  }
  return null;
}
