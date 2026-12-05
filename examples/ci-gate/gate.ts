import { scanWebsite, type ScanWebsiteOptions, type ScanResult, type Severity } from "../../src";

const ORDER: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1 };

export function passesGate(result: ScanResult, minimumScore: number, failOn: Severity = "high") {
  return result.score >= minimumScore && !result.issues.some((issue) => ORDER[issue.severity] >= ORDER[failOn]);
}

export async function scanAndGate(url: string, minimumScore: number, options: ScanWebsiteOptions = {}) {
  const result = await scanWebsite(url, options);
  return { result, passed: passesGate(result, minimumScore) };
}
