import type { Detector } from "./detectors/generic";
import type { Rule } from "./types";

export function defineRule(rule: Rule): Rule {
  return rule;
}

export function defineDetector(detector: Detector): Detector {
  return detector;
}
