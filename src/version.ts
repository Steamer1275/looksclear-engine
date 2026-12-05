/**
 * Version of the scanner engine and rule logic. Bump it whenever detection or scoring changes
 * in a way that could change a report, so reports from older engines show a "scan again" banner.
 * Stored in scan.summary.engineVersion; scans from before this field existed count as older.
 */
export const ENGINE_VERSION = "2026.12.04-r5";

export function isOutdatedReport(summary: { engineVersion?: string } | null | undefined, current: string = ENGINE_VERSION): boolean {
  return !summary?.engineVersion || summary.engineVersion !== current;
}
