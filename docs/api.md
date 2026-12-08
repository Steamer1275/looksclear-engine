# API reference

The public entry point is `@looksclear/engine`. The package is ESM and includes TypeScript declarations. This page documents every runtime export and exported type from that entry point; internal modules are not part of the public API.

Examples that call `scanWebsite` assume the loopback fixture shown in the README quick start is running.

## Runtime export inventory

| Export | Signature / value |
| --- | --- |
| `scanWebsite` | `(url: string, options?: ScanWebsiteOptions): Promise<ScanResult>` |
| `runScan` | `(options: ScanOptions): Promise<ScanResult>` |
| `defineRule` | `(rule: Rule): Rule` |
| `defineDetector` | `(detector: Detector): Detector` |
| `finding` | `(rule: Rule, evidence: Evidence[], extra?: Partial<Omit<Finding, "ruleId" \| "evidence">>): Finding` |
| `normaliseTarget` | `(input: string): URL` |
| `isPrivateAddress` | `(ip: string): boolean` |
| `isLocalHostname` | `(hostname: string): boolean` |
| `HttpClient` | `class HttpClient` with constructor and methods below |
| `ScanBlockedError` | `class ScanBlockedError extends Error` |
| `BlockedTargetError` | `class BlockedTargetError extends Error` |
| `InvalidUrlError` | `class InvalidUrlError extends Error` |
| `ScanTimeoutError` | `class ScanTimeoutError extends Error` |
| `ALL_PACKS` | `RulePack[]` |
| `RULES` | `Rule[]` |
| `RULES_BY_ID` | `Record<string, Rule>` |
| `CATEGORIES` | `{ id: CategoryId; label: string; letter: string; short: string }[]` |
| `DETECTORS` | `Record<string, Detector>` |
| `ENGINE_VERSION` | `string` behavior version |

The entry point has no default export and no CommonJS export.

## `scanWebsite`

```ts
scanWebsite(url: string, options?: ScanWebsiteOptions): Promise<ScanResult>
```

Use this for ordinary scans. `timeoutMs` bounds the whole scan, while `ruleTimeoutMs` bounds each custom rule or detector call. `timeoutMs: 0` disables only the overall deadline; per-request network timeouts and the custom-rule deadline still apply.

| Option | Type | Default | Notes |
| --- | --- | --- | --- |
| `jurisdictions` | `JurisdictionFilter[]` | `["UK", "EU", "US"]` | Jurisdictions to evaluate |
| `packs` | `RulePack[]` | `ALL_PACKS` | Packs allowed to run; site signals still gate non-core packs |
| `questionnaire` | `Questionnaire` | `{}` | Business facts not visible from public pages |
| `rules` | `Rule[]` | none | Extra rules; IDs must not collide with built-ins or each other |
| `detectors` | `Record<string, Detector>` | none | Extra detectors; names must not collide with built-ins |
| `browser` | `boolean` | `false` | Opt in to optional Playwright checks |
| `ai` | `boolean` | `false` | Opt in to optional AI policy analysis |
| `aiModel` | `string` | environment/default | Override AI model selection |
| `allowPrivateTargets` | `boolean` | `false` | Allow local targets for self-scans only |
| `timeoutMs` | `number` | `120_000` | Overall scan time in milliseconds; `0` disables the overall cap |
| `ruleTimeoutMs` | `number` | `10_000` | Per-call custom-rule timeout in milliseconds; must be positive |
| `onProgress` | `(event: { progress: number; stage: string }) => void \| Promise<void>` | none | Called at scan stage boundaries |

`rules` and `detectors` extend the built-in registries; they cannot replace a built-in ID or detector. `ruleTimeoutMs` is per custom rule evaluation, not a budget for each internal step. Asynchronous work can be rejected after the limit; synchronous JavaScript that blocks the event loop cannot be interrupted.

`aiModel` takes precedence over the `LOOKSCLEAR_AI_MODEL` environment variable, followed by the default model `claude-opus-5-5`. `ScanWebsiteOptions` is intentionally smaller than `ScanOptions`: it always runs in passive mode and creates its own overall abort signal. The lower-level `runScan` option fields are `url: string`, `questionnaire: Questionnaire`, `jurisdictions: JurisdictionFilter[]`, `mode: "passive" | "verified"`, `allowedPacks: RulePack[]`, `useBrowser: boolean`, `useAI: boolean`, and optional `ownershipVerified`, `aiModel`, `allowPrivateTargets`, `signal`, `extraRules`, `extraDetectors`, `ruleTimeoutMs`, `onRequest`, and `onProgress`.

```ts
interface ScanWebsiteOptions {
  jurisdictions?: JurisdictionFilter[];
  packs?: RulePack[];
  questionnaire?: Questionnaire;
  rules?: Rule[];
  detectors?: Record<string, Detector>;
  browser?: boolean;
  ai?: boolean;
  aiModel?: string;
  allowPrivateTargets?: boolean;
  timeoutMs?: number;
  ruleTimeoutMs?: number;
  onProgress?: ScanOptions["onProgress"];
}

interface ScanOptions {
  url: string;
  questionnaire: Questionnaire;
  jurisdictions: JurisdictionFilter[];
  mode: "passive" | "verified";
  ownershipVerified?: boolean; // required (true) when mode is "verified"
  allowedPacks: RulePack[];
  useBrowser: boolean;
  useAI: boolean;
  aiModel?: string;
  allowPrivateTargets?: boolean;
  signal?: AbortSignal;
  extraRules?: Rule[];
  extraDetectors?: Record<string, Detector>;
  ruleTimeoutMs?: number;
  onRequest?: () => void;
  onProgress?: (event: { progress: number; stage: string }) => void | Promise<void>;
}
```

```ts
import { scanWebsite } from "@looksclear/engine";
const result = await scanWebsite("http://127.0.0.1:4173", {
  allowPrivateTargets: true,
  jurisdictions: ["UK"],
  timeoutMs: 30_000,
});
console.log(result.score, result.issues.map(({ ruleId, severity }) => ({ ruleId, severity })));
```

## `ScanResult`

```ts
interface ScanResult {
  url: string;
  finalUrl: string;
  domain: string;
  score: number;
  categoryScores: CategoryScore[];
  issues: Issue[];
  summary: ScanSummary;
}
```

`score` is a 0–100 risk summary, not a measure of legal compliance. Each `Issue` includes its stable `ruleId`, category, severity, title, description, jurisdictions, law references, consequence, fix, confidence, confidence label, evidence, detection method, and rank. `summary` reports pages, vendors, rule counts, mode usage, duration, notes, and optional observed behavior. See the exported types for complete field definitions.

The returned `Issue` shape is:

```ts
interface Issue {
  ruleId: string;
  category: CategoryId;
  severity: Severity;
  title: string;
  description: string;
  jurisdictions: Jurisdiction[];
  laws: LawRef[];
  consequence: Consequence;
  fix: Rule["fix"];
  evidence: Evidence[];
  note?: string;
  confidence: number; // 0..1
  method: DetectionMethod;
  rank: number;
  confidenceLabel?: ConfidenceLabel;
  appliesBecause?: string;
  observedAt?: string;
  locked?: boolean;
}
```

`summary` contains `pagesScanned`, `vendors`, severity `counts`, `rulesChecked`, `browserUsed`, `aiUsed`, `packsRun`, `packsAvailable`, `durationMs`, `notes`, and `technologies`. Depending on the scan, it may also contain `observed`, `changes`, `unconfirmed`, `interstitial`, and `engineVersion`.

```ts
const result = await scanWebsite("http://127.0.0.1:4173", { allowPrivateTargets: true });
for (const issue of result.issues) {
  console.log(issue.ruleId, issue.confidenceLabel, issue.evidence);
}
```

Confidence labels:

- `proven`: directly observed behavior, headers, DNS, or TLS evidence.
- `likely`: page or policy evidence that supports the finding.
- `needs_review`: the result depends on business context or uncertain evidence.

## Lower-level scanning and plugin helpers

```ts
runScan(options: ScanOptions): Promise<ScanResult>
defineRule(rule: Rule): Rule
defineDetector(detector: Detector): Detector
finding(rule: Rule, evidence: Evidence[], options?: Partial<Omit<Finding, "ruleId" | "evidence">>): Finding
```

`runScan` is the lower-level orchestrator and expects a complete `ScanOptions`; it does not create an overall timeout unless the caller passes `signal`. `ScanOptions` requires `url`, `questionnaire`, `jurisdictions`, `mode`, `allowedPacks`, `useBrowser`, and `useAI`; it also accepts `ownershipVerified`, `aiModel`, `allowPrivateTargets`, `signal`, `extraRules`, `extraDetectors`, `ruleTimeoutMs`, `onRequest`, and `onProgress`. `defineRule` and `defineDetector` preserve TypeScript inference and return their input unchanged. `finding` creates a detector result from a rule and short evidence.

### Verified mode

`mode: "passive"` behaves like `scanWebsite`. `mode: "verified"` is for services that have already proved the requester controls the target. It raises the request budget from 70 to 120 and the page limit from 14 to 30, runs the two `verified`-method rules that have built-in detectors (SEC-029 and SEC-040), and adds these active, read-only probes. IP-005 is also a `verified`-method rule, but this package has no detector for it, so it never runs.

The probes are:

- a request carrying a harmless `.invalid` redirect-test URL, to confirm open redirects;
- GET requests for `/.git/HEAD`, `/.git/config`, `/.env`, `/.env.local`, `/.env.production`, `/.svn/entries` and `/.DS_Store` (contents are matched in memory, never stored);
- a certificate-transparency lookup of the registrable domain at `crt.sh`;
- when the site ships a Supabase project URL and public key, reads of the project's API description, up to 25 tables (one row each) and the storage bucket list; when it ships a Firebase database URL or project ID, one shallow read of that database. Findings name readable tables, buckets or database hosts, never row contents.

`runScan` throws a `TypeError` for verified mode unless `ownershipVerified` is exactly `true`, and for any `mode` other than `"passive"` or `"verified"`. Both checks happen before any network request. The engine does not verify ownership itself: `ownershipVerified: true` records that your application did, for example with a DNS TXT record or an HTML meta tag. SSRF protection and `allowPrivateTargets` behave the same in both modes.

```ts
import { runScan } from "@looksclear/engine";
const result = await runScan({
  url: "https://staging.example.com",
  mode: "verified",
  ownershipVerified: true, // set only after your own ownership check succeeded
  questionnaire: {},
  jurisdictions: ["UK", "EU", "US"],
  allowedPacks: ["core"],
  useBrowser: false,
  useAI: false,
  signal: AbortSignal.timeout(180_000),
});
```

```ts
import { defineDetector, defineRule, finding } from "@looksclear/engine";
const rule = defineRule({ /* complete Rule */ } as Rule);
const detector = defineDetector((context, activeRule) =>
  context.pages.length ? [] : [finding(activeRule, [{ detail: "No pages were parsed." }])],
);
```

## Network helpers and `HttpClient`

```ts
normaliseTarget(input: string): URL
isPrivateAddress(address: string): boolean
isLocalHostname(hostname: string): boolean
class HttpClient {
  constructor(options?: { allowPrivate?: boolean; spacingMs?: number; maxRequests?: number; signal?: AbortSignal; onRequest?: () => void });
  get(url: string, options?: { maxBytes?: number; accept?: string; method?: "GET" | "HEAD"; followRedirects?: boolean; userAgent?: string }): Promise<FetchResult | null>;
  timeToFirstByte(url: string): Promise<number | null>;
  setCrawlDelay(seconds: number): void;
  readonly requestCount: number;
}
```

`normaliseTarget` adds `https://` when no scheme is present and throws for malformed or unsupported targets. The address helpers are useful when building a defensive scanner; they are not a substitute for connection-time DNS validation. `HttpClient` is the engine's polite HTTP client and returns `null` for ordinary network failures and exhausted request budgets.

`HttpClient` also exposes read-only `allowPrivate`, `maxRequests`, and `requestCount` properties. `get` resolves to `null` on ordinary network failure or budget exhaustion and rejects with `BlockedTargetError` or `ScanTimeoutError` when the corresponding guard fires. A returned fetch record has `url`, `finalUrl`, `status`, `headers`, `setCookies`, `body`, `bytes`, `truncated`, `ttfbMs`, `redirects`, and `contentType`.

```ts
import { isPrivateAddress, isLocalHostname, normaliseTarget } from "@looksclear/engine";
const target = normaliseTarget("example.com");
console.log(target.href, isPrivateAddress("127.0.0.1"), isLocalHostname("service.localhost"));
```

## Constants and registries

```ts
ALL_PACKS: RulePack[]
RULES: Rule[]
RULES_BY_ID: Record<string, Rule>
CATEGORIES: { id: CategoryId; label: string; letter: string; short: string }[]
DETECTORS: Record<string, Detector>
ENGINE_VERSION: string
```

These are the built-in pack list, rule definitions, rule lookup, category metadata, detector registry, and scanner behavior version. Treat rule IDs as stable public identifiers. `ENGINE_VERSION` changes when scan behavior changes; it is independent of the npm package version.

```ts
import { ALL_PACKS, ENGINE_VERSION, RULES_BY_ID } from "@looksclear/engine";
console.log(ENGINE_VERSION, ALL_PACKS, RULES_BY_ID["SEC-004"]?.title);
```

## Errors

| Error | When it is thrown |
| --- | --- |
| `InvalidUrlError(message: string)` | `normaliseTarget` or a scan receives malformed input, a non-HTTP(S) scheme, URL credentials, or a non-full hostname |
| `ScanBlockedError(message: string, reason: "robots" \| "private" \| "unreachable" \| "optout" \| "bot_protection")` | The scan cannot proceed because of robots policy, private target protection, opt-out, a challenge, or an unreachable host; inspect the public `reason` property |
| `BlockedTargetError(message: string)` | `HttpClient` rejects a request or redirect that resolves to a local/private address |
| `ScanTimeoutError(message = "The scan exceeded its time limit.")` | The overall `scanWebsite` deadline expires, a supplied `runScan` signal aborts, or an HTTP client observes the aborted scan signal |
| `RangeError` | `scanWebsite` receives a negative/non-finite `timeoutMs` or non-positive/non-finite `ruleTimeoutMs` |
| `TypeError` | A custom rule ID or detector name collides with a built-in or another plugin, a custom rule references a missing detector, or `runScan` receives an unknown `mode` or verified mode without `ownershipVerified: true` |

```ts
import { ScanBlockedError, ScanTimeoutError, scanWebsite } from "@looksclear/engine";
try {
  await scanWebsite("http://127.0.0.1:4173", { allowPrivateTargets: true, timeoutMs: 5_000 });
} catch (error) {
  if (error instanceof ScanTimeoutError) console.error("Scan timed out");
  else if (error instanceof ScanBlockedError) console.error(error.reason);
  else throw error;
}
```

An asynchronous custom rule that exceeds `ruleTimeoutMs` is skipped with a note in `result.summary.notes`; it does not reject an otherwise successful scan. A thrown custom rule is noted as `Custom rule "<id>" failed: <message>`. A synchronous infinite loop cannot be interrupted in-process; isolate untrusted plugins in a worker thread or child process.

## CLI

```sh
looksclear <url> [--json] [--jurisdictions UK,EU,US] [--packs core,ecommerce,...]
  [--browser] [--ai] [--allow-private] [--timeout <seconds>]
  [--fail-under <score>] [--fail-on critical|high|medium|low] [--help] [--version]
```

| Exit code | Meaning |
| ---: | --- |
| `0` | Scan completed and no configured threshold failed |
| `1` | `--fail-under` or `--fail-on` threshold failed. Each failed threshold is printed to stderr as a `Threshold failed:` line, so `--json` output on stdout stays parseable |
| `2` | Invalid CLI arguments or usage |
| `3` | Scan was blocked or failed, including timeout; the error message is printed to stderr |

`--timeout` is in seconds; `0` disables the overall cap. `--version` prints the npm package version (`0.1.0` for this release), not the independent `ENGINE_VERSION` scan-behavior identifier. AI analysis requires the optional `@anthropic-ai/sdk` peer, `ANTHROPIC_API_KEY`, and opt-in; `LOOKSCLEAR_AI_MODEL` can override the default model name. The CLI only runs passive scans; verified mode is available through `runScan` alone.

```sh
npx looksclear http://127.0.0.1:4173 --allow-private --json --timeout 45
```

## Environment variables

| Variable | Effect |
| --- | --- |
| `ANTHROPIC_API_KEY` | Enables AI policy reading when `ai: true` (or `useAI: true`) and `@anthropic-ai/sdk` is installed |
| `LOOKSCLEAR_AI_MODEL` | Default model for AI policy reading when `aiModel` is not passed |
| `LOOKSCLEAR_BOT_INFO_URL` | Absolute http(s) URL placed in the `LooksClearBot` user agent so site owners can find the operator's scanning policy. Defaults to this project's `SECURITY.md`; invalid values are ignored |
| `SCANNER_DISABLE_BROWSER` | `true` disables browser mode even when it is requested |
| `NODE_ENV` | Outside `production`, failing built-in detectors are logged with `console.warn` |

## Exported types

The entry point re-exports these types from its `types` module: `Severity`, `Jurisdiction`, `JurisdictionFilter`, `CategoryId`, `RulePack`, `DetectionMethod`, `LawRef`, `FineInfo`, `Consequence`, `FixTemplateId`, `QuestionnaireCondition`, `Rule`, `Questionnaire`, `ScanOptions`, `Evidence`, `ConfidenceLabel`, `Finding`, `Issue`, `CategoryScore`, `DetectedVendor`, `VendorCategory`, `ScanSummary`, `UnconfirmedCheck`, `ObservedBehaviour`, `ConsentStateId`, `ConsentStateResult`, `ChangeKind`, `ChangeEvent`, `ChangeSet`, and `ScanResult`. It also exports `ScanWebsiteOptions`, `ScanContext`, and `Detector`.

Key input types:

```ts
type Severity = "critical" | "high" | "medium" | "low";
type Jurisdiction = "UK" | "EU" | "US" | "US-STATE" | "INTL";
type JurisdictionFilter = "UK" | "EU" | "US";
type RulePack = "core" | "ecommerce" | "subscriptions" | "ai" | "ugc" | "employment" | "kids" | "health" | "finance";
type DetectionMethod = "passive" | "browser" | "dns" | "ai" | "questionnaire" | "repo" | "verified";
type ConfidenceLabel = "proven" | "likely" | "needs_review";
```

The custom detector contract and context are:

```ts
type Detector = (ctx: ScanContext, rule: Rule) => Finding[] | Promise<Finding[]>;

interface ScanContext {
  options: ScanOptions;
  q: Questionnaire;
  target: URL;
  origin: string;
  hostname: string;
  domain: string;
  isLocal: boolean;
  mobileViewport?: string;
  hstsPreloaded?: boolean;
  http: HttpClient;
  robots: Robots;
  home: PageSnapshot;
  pages: PageSnapshot[];
  linkedKinds: Map<PageKind, { url: string; fromHome: boolean; status?: number }>;
  brokenLinks: { url: string; status: number; kind: PageKind }[];
  tls: TlsInfo | null;
  httpRedirect: { checked: boolean; redirectsToHttps: boolean; status?: number; servesHttp: boolean };
  emailDns: EmailDnsInfo | null;
  assets: Asset[];
  vendors: DetectedVendor[];
  browser: BrowserHomeResult | null;
  consentStates: ConsentStateResult[];
  securityTxt: { checked: boolean; found: boolean; url?: string; contact?: string; expires?: string };
  policies: Partial<Record<"privacy" | "cookies" | "terms" | "refund" | "accessibility" | "shipping" | "ai", PolicyDoc>>;
  policyAnalysis: PolicyAnalysis | null;
  allText: string;
  marketingText: string;
  signals: Signals;
  technologies: { name: string; version?: string }[];
  priorFindings: Finding[];
  notes: string[];
}
```

`ScanContext` also refers to the internal declaration types `PageSnapshot`, `PageKind`, `Robots`, `TlsInfo`, `EmailDnsInfo`, `BrowserHomeResult`, `PolicyDoc`, `Asset`, `PolicyAnalysis`, and `Signals`. Those are available as field types through the shipped declarations but are not standalone root exports.

`Rule` contains `id`, `category`, `title`, `description`, `severity`, `jurisdictions`, `packs`, `detection`, `laws`, `consequence`, and `fix`. `Questionnaire` carries optional business facts including `audience`, `basedIn`, `sellsTo`, `takesPayments`, `subscriptions`, `hasAccounts`, `usesAI`, `servesUnder18`, `healthData`, `financialData`, `physicalGoods`, `userContent`, `automatedDecisions`, and `largeBusiness`. The named type exports also include `FineInfo`, `Consequence`, `QuestionnaireCondition`, `DetectedVendor`, `VendorCategory`, `CategoryScore`, `UnconfirmedCheck`, `ObservedBehaviour`, `ConsentStateId`, `ConsentStateResult`, `ChangeKind`, `ChangeEvent`, and `ChangeSet`; their complete fields are in the TypeScript declarations.

```ts
import type { Issue, Questionnaire, Rule, ScanResult } from "@looksclear/engine";
const questionnaire: Questionnaire = { audience: "consumers", takesPayments: true };
function firstIssue(result: ScanResult): Issue | undefined { return result.issues[0]; }
const customRule: Pick<Rule, "id" | "severity"> = { id: "EXAMPLE-001", severity: "low" };
void questionnaire; void firstIssue; void customRule;
```
