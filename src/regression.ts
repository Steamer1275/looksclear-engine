/**
 * Regression accounting for the real-site suite (fixtures/regression/sites.json).
 * Pure functions so the maths is unit-tested; scripts/regression.ts does the scanning.
 */

export type SiteType = "shop" | "saas" | "agency" | "content" | "public-sector";

export interface SiteFixture {
  url: string;
  name: string;
  country: "UK" | "EU" | "US";
  type: SiteType;
  /** Rule IDs a reviewer confirmed are genuine issues on this site: must fire. */
  expect?: string[];
  /** Rule IDs a reviewer confirmed would be wrong on this site: must not fire. */
  mustNotFire?: string[];
  /** Known false positives still firing (tracked, not yet fixed). */
  knownFalsePositives?: string[];
  /** Known genuine issues we still miss (tracked, not yet fixed). */
  knownMisses?: string[];
  /** Last recorded rule IDs (unreviewed); used to spot drift between runs. */
  baseline?: string[];
  /** Set when the site can't be scanned (robots.txt, bot protection, unreachable). */
  skip?: string;
  notes?: string;
}

export interface SiteRun {
  ok: boolean;
  blocked?: string;
  error?: string;
  score?: number;
  ruleIds: string[];
  /** Per-finding detail for hand review: rule, severity, confidence label and first evidence. */
  issues?: { id: string; sev: string; label?: string; ev?: string }[];
  durationMs?: number;
  requestCount?: number;
}

export interface SiteOutcome {
  url: string;
  status: "scanned" | "skipped" | "error";
  reason?: string;
  catches: string[];
  misses: string[];
  falsePositives: string[];
  knownFalsePositives: string[];
  knownMisses: string[];
  /** Fired now but not in the baseline (or the reverse): unreviewed drift. */
  newSinceBaseline: string[];
  goneSinceBaseline: string[];
  /** Repeat-scan consistency. */
  repeat?: { runs: number; stable: boolean; flaky: string[]; scoreSpread: number };
}

export interface SuiteSummary {
  sites: number;
  scanned: number;
  skipped: number;
  errors: number;
  catches: number;
  misses: number;
  falsePositives: number;
  knownFalsePositives: number;
  knownMisses: number;
  expectedTotal: number;
  /** catches / (catches + misses) over reviewed expectations. */
  recall: number | null;
  repeatChecked: number;
  repeatStable: number;
  flakyRules: Record<string, number>;
  maxScoreSpread: number;
}

const uniq = (a: string[]) => [...new Set(a)].sort();

/** Compare one site's runs to its fixture. The first successful run is the one scored. */
export function assessSite(f: SiteFixture, runs: SiteRun[]): SiteOutcome {
  const empty = { catches: [], misses: [], falsePositives: [], knownFalsePositives: [], knownMisses: [], newSinceBaseline: [], goneSinceBaseline: [] };
  const blocked = runs.find((r) => r.blocked);
  if (blocked) return { url: f.url, status: "skipped", reason: blocked.blocked, ...empty };
  const good = runs.filter((r) => r.ok);
  if (!good.length) return { url: f.url, status: "error", reason: runs[0]?.error ?? "no runs", ...empty };
  const fired = new Set(good[0].ruleIds);
  const expect = f.expect ?? [];
  const mustNot = f.mustNotFire ?? [];
  const baseline = f.baseline ? new Set(f.baseline) : null;
  const outcome: SiteOutcome = {
    url: f.url,
    status: "scanned",
    catches: uniq(expect.filter((r) => fired.has(r))),
    misses: uniq(expect.filter((r) => !fired.has(r))),
    falsePositives: uniq(mustNot.filter((r) => fired.has(r))),
    knownFalsePositives: uniq((f.knownFalsePositives ?? []).filter((r) => fired.has(r))),
    knownMisses: uniq((f.knownMisses ?? []).filter((r) => !fired.has(r))),
    newSinceBaseline: baseline ? uniq([...fired].filter((r) => !baseline.has(r))) : [],
    goneSinceBaseline: baseline ? uniq([...baseline].filter((r) => !fired.has(r))) : [],
  };
  if (good.length > 1) outcome.repeat = consistency(good);
  return outcome;
}

/** Rules that appear in some runs but not others, and how far the score moved. */
export function consistency(runs: Pick<SiteRun, "ruleIds" | "score">[]): NonNullable<SiteOutcome["repeat"]> {
  const sets = runs.map((r) => new Set(r.ruleIds));
  const all = uniq(runs.flatMap((r) => r.ruleIds));
  const flaky = all.filter((id) => !sets.every((s) => s.has(id)));
  const scores = runs.map((r) => r.score ?? 0);
  return { runs: runs.length, stable: flaky.length === 0, flaky, scoreSpread: Math.max(...scores) - Math.min(...scores) };
}

export function summarise(outcomes: SiteOutcome[]): SuiteSummary {
  const scanned = outcomes.filter((o) => o.status === "scanned");
  const sum = (k: "catches" | "misses" | "falsePositives" | "knownFalsePositives" | "knownMisses") => scanned.reduce((n, o) => n + o[k].length, 0);
  const catches = sum("catches");
  const misses = sum("misses");
  const repeats = scanned.filter((o) => o.repeat);
  const flakyRules: Record<string, number> = {};
  for (const o of repeats) for (const id of o.repeat!.flaky) flakyRules[id] = (flakyRules[id] ?? 0) + 1;
  return {
    sites: outcomes.length,
    scanned: scanned.length,
    skipped: outcomes.filter((o) => o.status === "skipped").length,
    errors: outcomes.filter((o) => o.status === "error").length,
    catches,
    misses,
    falsePositives: sum("falsePositives"),
    knownFalsePositives: sum("knownFalsePositives"),
    knownMisses: sum("knownMisses"),
    expectedTotal: catches + misses,
    recall: catches + misses ? Math.round((catches / (catches + misses)) * 1000) / 1000 : null,
    repeatChecked: repeats.length,
    repeatStable: repeats.filter((o) => o.repeat!.stable).length,
    flakyRules,
    maxScoreSpread: repeats.reduce((m, o) => Math.max(m, o.repeat!.scoreSpread), 0),
  };
}
