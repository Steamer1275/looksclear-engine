import { accessibilityDetectors, siteHealthDetectors } from "./accessibility";
import {
  childrenDetectors,
  consumerDetectors,
  employmentDetectors,
  healthDetectors,
  ipDetectors,
  marketingDetectors,
  paymentDetectors,
  platformDetectors,
  ugcDetectors,
} from "./consumer";
import { headerMissing, questionnairePrompt, textPattern, type Detector } from "./generic";
import { aiDetectors, cookieDetectors, privacyDetectors } from "./privacy";
import { appsecDetectors } from "./appsec";
import { securityDetectors } from "./security";

/**
 * Detector registry. Rules reference detectors by name. Rules whose detector isn't
 * registered (e.g. repo.* until the GitHub App ships) are skipped and listed as
 * "not checked" rather than passed.
 */
export const DETECTORS: Record<string, Detector> = {
  "text.pattern": textPattern,
  "header.missing": headerMissing,
  "questionnaire.prompt": questionnairePrompt,
  ...privacyDetectors,
  ...cookieDetectors,
  ...aiDetectors,
  ...consumerDetectors,
  ...marketingDetectors,
  ...childrenDetectors,
  ...ugcDetectors,
  ...paymentDetectors,
  ...healthDetectors,
  ...ipDetectors,
  ...platformDetectors,
  ...employmentDetectors,
  ...securityDetectors,
  ...appsecDetectors,
  ...accessibilityDetectors,
  ...siteHealthDetectors,
};

/** Detectors that read other findings, so they run in a second pass. */
export const SECOND_PASS = new Set(["accessibility.ada_ecommerce"]);

export type { Detector };
