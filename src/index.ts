/**
 * @looksclear/engine — passive website compliance and trust scanner.
 *
 *   import { scanWebsite } from "@looksclear/engine";
 *   const result = await scanWebsite("https://example.com");
 *   console.log(result.score, result.issues);
 */
import { runScan } from "./engine";
import { ScanTimeoutError } from "./engine/net";
import type { Detector } from "./detectors/generic";
import type { JurisdictionFilter, Questionnaire, Rule, RulePack, ScanOptions, ScanResult } from "./types";

export const ALL_PACKS: RulePack[] = ["core", "ecommerce", "subscriptions", "ai", "ugc", "employment", "kids", "health", "finance"];

export interface ScanWebsiteOptions {
  /** Jurisdictions to check against. Default: UK, EU and US. */
  jurisdictions?: JurisdictionFilter[];
  /** Rule packs to allow. Packs only run when the site matches them. Default: all packs. */
  packs?: RulePack[];
  /** Facts about the business that can't be seen from outside (sells online, has accounts, ...). */
  questionnaire?: Questionnaire;
  /** Additional rules to run alongside the built-in rule library. */
  rules?: Rule[];
  /** Additional detector implementations referenced by rules. */
  detectors?: Record<string, Detector>;
  /** Use a headless Chromium (needs the optional `playwright` package). Default: false. */
  browser?: boolean;
  /** Use Claude to read policies (needs `@anthropic-ai/sdk` and ANTHROPIC_API_KEY). Default: false. */
  ai?: boolean;
  /** Override the model used for AI policy analysis. */
  aiModel?: string;
  /** Allow localhost / private-network targets. Only for scanning your own dev server. Default: false. */
  allowPrivateTargets?: boolean;
  /** Maximum scan duration in milliseconds. Default: 120000; set to 0 for no overall cap. */
  timeoutMs?: number;
  /** Maximum time per custom rule in milliseconds. Default: 10000. */
  ruleTimeoutMs?: number;
  onProgress?: ScanOptions["onProgress"];
}

/** Scan a public website passively and return a scored, ranked list of potential issues. */
export async function scanWebsite(url: string, options: ScanWebsiteOptions = {}): Promise<ScanResult> {
  const timeoutMs = options.timeoutMs ?? 120_000;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) throw new RangeError("timeoutMs must be 0 or a positive number");
  const ruleTimeoutMs = options.ruleTimeoutMs ?? 10_000;
  if (!Number.isFinite(ruleTimeoutMs) || ruleTimeoutMs <= 0) throw new RangeError("ruleTimeoutMs must be a positive number");
  const controller = new AbortController();
  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
  let rejectOnAbort: (() => void) | undefined;
  const abortPromise = new Promise<never>((_, reject) => {
    rejectOnAbort = () => reject(new ScanTimeoutError());
    controller.signal.addEventListener("abort", rejectOnAbort, { once: true });
    if (controller.signal.aborted) rejectOnAbort();
  });
  try {
    return await Promise.race([runScan({
      url,
      questionnaire: options.questionnaire ?? {},
      extraRules: options.rules,
      extraDetectors: options.detectors,
      jurisdictions: options.jurisdictions ?? ["UK", "EU", "US"],
      mode: "passive",
      allowedPacks: options.packs ?? ALL_PACKS,
      useBrowser: options.browser ?? false,
      useAI: options.ai ?? false,
      aiModel: options.aiModel,
      allowPrivateTargets: options.allowPrivateTargets ?? false,
      signal: controller.signal,
      ruleTimeoutMs,
      onProgress: options.onProgress,
    }), abortPromise]);
  } finally {
    if (timer) clearTimeout(timer);
    if (rejectOnAbort) controller.signal.removeEventListener("abort", rejectOnAbort);
  }
}

export { runScan, ScanBlockedError } from "./engine";
export { BlockedTargetError, InvalidUrlError, ScanTimeoutError, normaliseTarget } from "./engine/net";
export { RULES, RULES_BY_ID, CATEGORIES } from "./rules";
export { DETECTORS } from "./detectors";
export { ENGINE_VERSION } from "./version";
export { finding } from "./engine/context";
export { defineRule, defineDetector } from "./plugin";
export { isPrivateAddress, isLocalHostname, HttpClient } from "./engine/net";
export type { ScanContext } from "./engine/context";
export type { Detector } from "./detectors/generic";
export type * from "./types";
