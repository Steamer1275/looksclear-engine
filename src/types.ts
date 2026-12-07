import type { Detector } from "./detectors/generic";

/**
 * Shared scanner types. The rule library (src/rules) is pure data typed by
 * `Rule`; detectors (src/detectors) are code that rules reference by name.
 * New laws can be added by writing a new rule that reuses an existing detector,
 * including the generic `text.pattern`, `header.missing` and `vendor.present` detectors.
 */

export type Severity = "critical" | "high" | "medium" | "low";

/** UK, EU, US federal, US state. The UI toggle groups US + US-STATE as "US". */
export type Jurisdiction = "UK" | "EU" | "US" | "US-STATE" | "INTL";
export type JurisdictionFilter = "UK" | "EU" | "US";

export type CategoryId =
  | "privacy"
  | "cookies"
  | "ai"
  | "consumer"
  | "marketing"
  | "accessibility"
  | "children"
  | "ugc"
  | "security"
  | "payments"
  | "health"
  | "ip"
  | "platform"
  | "employment"
  | "site_health";

/** Rule packs. `core` always runs; the others switch on from the questionnaire or detected signals. */
export type RulePack =
  | "core"
  | "ecommerce"
  | "subscriptions"
  | "ai"
  | "ugc"
  | "employment"
  | "kids"
  | "health"
  | "finance";

/** Premium packs that need the Business plan or above when switched on by the questionnaire. */
export const PREMIUM_PACKS: RulePack[] = ["kids", "health", "finance"];

/**
 * How a rule is detected.
 * - passive: HTML, headers and public files any visitor's browser receives
 * - browser: needs a real headless browser load with no interaction (Playwright)
 * - dns: public DNS / TLS records
 * - ai: Claude reads public text (policies, reviews, claims) and returns structured JSON
 * - questionnaire: answers the user gave us
 * - repo: only on a GitHub repo the user owns and connected (step 7)
 * - verified: only on a site where ownership is proved (DNS TXT or meta tag)
 */
export type DetectionMethod = "passive" | "browser" | "dns" | "ai" | "questionnaire" | "repo" | "verified";

export interface LawRef {
  name: string;
  /** Article / section / regulation number, if any. */
  ref?: string;
  jurisdiction: Jurisdiction;
  url: string;
}

export interface FineInfo {
  /** Exactly as published by the official source. */
  text: string;
  sourceUrl: string;
  /** ISO date the figure was last checked against the source. */
  checkedAt: string;
}

export interface Consequence {
  /** Calm, plain-English description of the possible exposure. */
  summary: string;
  /** Only present when an official or reputable source publishes a figure. */
  fine?: FineInfo;
  lawsuit?: string;
  platform?: string;
}

export type FixTemplateId =
  | "privacy_policy"
  | "cookie_policy"
  | "terms"
  | "refund_policy"
  | "ai_disclosure"
  | "accessibility_statement"
  | "cancellation_flow"
  | "affiliate_disclosure"
  | "age_gate"
  | "security_headers"
  | "security_txt"
  | "review_policy"
  | "content_policy";

export interface QuestionnaireCondition {
  /** All listed answers must be true. */
  all?: (keyof Questionnaire)[];
  /** At least one listed answer must be true. */
  any?: (keyof Questionnaire)[];
}

export interface Rule {
  id: string;
  category: CategoryId;
  title: string;
  /** "Why it matters", shown in the expandable section. */
  description: string;
  severity: Severity;
  jurisdictions: Jurisdiction[];
  packs: RulePack[];
  detection: {
    method: DetectionMethod;
    /** Detector name in the detector registry. */
    detector: string;
    params?: Record<string, unknown>;
    /** Only run when these questionnaire answers apply. */
    appliesWhen?: QuestionnaireCondition;
  };
  laws: LawRef[];
  consequence: Consequence;
  fix: {
    summary: string;
    steps: string[];
    template?: FixTemplateId;
    code?: { language: string; snippet: string };
  };
}

// ---------------------------------------------------------------------------
// Questionnaire
// ---------------------------------------------------------------------------
export interface Questionnaire {
  description?: string;
  audience?: "consumers" | "businesses" | "both";
  basedIn?: "UK" | "EU" | "US" | "other";
  sellsTo?: JurisdictionFilter[];
  takesPayments?: boolean;
  subscriptions?: boolean;
  hasAccounts?: boolean;
  usesAI?: boolean;
  servesUnder18?: boolean;
  healthData?: boolean;
  financialData?: boolean;
  physicalGoods?: boolean;
  userContent?: boolean;
  automatedDecisions?: boolean;
  /** UK turnover of £36m or more (Modern Slavery Act s54 threshold). */
  largeBusiness?: boolean;
}

// ---------------------------------------------------------------------------
// Scan inputs / outputs
// ---------------------------------------------------------------------------
export interface ScanOptions {
  url: string;
  questionnaire: Questionnaire;
  jurisdictions: JurisdictionFilter[];
  /**
   * `passive` makes ordinary page requests only. `verified` adds active, read-only probes of the target and of
   * backends its code exposes (see SECURITY.md), so it also requires `ownershipVerified: true`.
   */
  mode: "passive" | "verified";
  /**
   * Required for `mode: "verified"`. Set it only after your own application has proved that the person
   * requesting the scan controls the target (for example with a DNS TXT record or meta tag). The engine does
   * not check ownership itself; this flag records that the caller did.
   */
  ownershipVerified?: boolean;
  /** Packs the caller's plan allows. Core is always included. */
  allowedPacks: RulePack[];
  /** Use a headless browser if one is available. */
  useBrowser: boolean;
  /** Use Claude for policy reading and claim checks if a key is configured. */
  useAI: boolean;
  /** Override the model used for AI policy analysis. */
  aiModel?: string;
  /** Allow scanning private / loopback addresses (self-scan in CI only). */
  allowPrivateTargets?: boolean;
  /** Abort the scan when its caller's wall-clock budget expires. */
  signal?: AbortSignal;
  /** Additional rules to run alongside the built-in rule library. */
  extraRules?: Rule[];
  /** Additional detector implementations referenced by extraRules. */
  extraDetectors?: Record<string, Detector>;
  /** Maximum time for each custom rule evaluation in milliseconds. Default: 10000. */
  ruleTimeoutMs?: number;
  /** Internal instrumentation for counting network attempts in regression reports. */
  onRequest?: () => void;
  onProgress?: (p: { progress: number; stage: string }) => void | Promise<void>;
}

export interface Evidence {
  url?: string;
  /** Short snippet, never a full secret. */
  snippet?: string;
  detail?: string;
}

/**
 * How sure a finding is, in words customers can act on:
 * - proven: directly observed (browser behaviour, response headers, DNS/TLS)
 * - likely: document or wording analysis, with the evidence quoted
 * - needs_review: depends on business context we can't see from outside
 */
export type ConfidenceLabel = "proven" | "likely" | "needs_review";

export interface Finding {
  ruleId: string;
  evidence: Evidence[];
  /** Optional detector-specific note shown above the evidence. */
  note?: string;
  /** Detectors may raise or lower the default severity with a reason. */
  severity?: Severity;
  /** 0–1. Lower-confidence findings are labelled "Check this". */
  confidence?: number;
}

export interface Issue {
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
  confidence: number;
  method: DetectionMethod;
  rank: number;
  /** Older stored scans may not have these; see `confidenceLabelOf`. */
  confidenceLabel?: ConfidenceLabel;
  /** Plain-English reason this rule applies to this site. */
  appliesBecause?: string;
  /** ISO time the evidence was observed. */
  observedAt?: string;
  /** Report-only: evidence and fix steps withheld for this plan. */
  locked?: boolean;
}

export interface CategoryScore {
  category: CategoryId;
  score: number;
  issues: number;
  checked: number;
}

export interface DetectedVendor {
  id: string;
  name: string;
  category: VendorCategory;
  /** Names and domains to look for in a privacy policy. */
  policyAliases: string[];
  evidence: string[];
  firedBeforeConsent?: boolean;
}

export type VendorCategory =
  | "analytics"
  | "advertising"
  | "session_replay"
  | "chat"
  | "ai"
  | "payments"
  | "crm"
  | "email"
  | "fingerprinting"
  | "consent"
  | "tag_manager"
  | "video"
  | "social"
  | "cdn"
  | "reviews"
  | "captcha"
  | "bnpl"
  | "ecommerce"
  | "fonts"
  | "storage"
  | "auth";

export interface ScanSummary {
  pagesScanned: { url: string; kinds: string[]; status: number }[];
  vendors: { id: string; name: string; category: VendorCategory; firedBeforeConsent?: boolean }[];
  counts: Record<Severity, number>;
  rulesChecked: number;
  browserUsed: boolean;
  aiUsed: boolean;
  packsRun: RulePack[];
  /** Packs that signals suggest but the plan doesn't include. */
  packsAvailable: RulePack[];
  durationMs: number;
  notes: string[];
  technologies: { name: string; version?: string }[];
  /** Behaviour fingerprints used by ChangeWatch (absent on older scans). */
  observed?: ObservedBehaviour;
  /** ChangeWatch diff against the previous scan of the same monitored site. */
  changes?: ChangeSet | null;
  /**
   * Checks that matched but can't be confirmed without a real browser (fetch-only scans).
   * Shown separately and left out of the score.
   */
  unconfirmed?: UnconfirmedCheck[];
  /** We were served a consent wall, maintenance page or empty bot response instead of the home page. */
  interstitial?: "consent" | "maintenance" | "empty";
  /** ENGINE_VERSION that produced this report (absent on scans from before round 4). */
  engineVersion?: string;
}

export interface UnconfirmedCheck {
  ruleId: string;
  title: string;
  category: CategoryId;
  detail: string;
  reason: string;
}

export interface ObservedBehaviour {
  /** Third-party script hosts seen in page source or loaded by the browser. */
  thirdPartyScripts: string[];
  /** Cookie names (random suffixes normalised) set on first load. */
  cookies: { name: string; domain: string; firstParty: boolean }[];
  /** Policy documents read, with a hash of the full text and per-sentence hashes. */
  policies: { kind: string; url: string; hash: string; sentences: string[] }[];
  /** Cookie-consent journey results (browser scans with a banner only). */
  consent?: ConsentStateResult[];
}

export type ConsentStateId = "first_visit" | "accept_all" | "reject_all" | "customise" | "reload_after_reject" | "reload_after_accept";

export interface ConsentStateResult {
  state: ConsentStateId;
  /** False when we couldn't reach this state (e.g. no reject button). */
  ok: boolean;
  /** Label of the control we clicked to reach this state. */
  clicked?: string;
  /** Non-essential trackers that sent requests in this state. */
  trackers: { vendorId: string; name: string; url: string }[];
  /** Tracking cookies newly present in this state. */
  cookies: string[];
  /** The banner was showing again (choice not remembered). */
  bannerShown?: boolean;
  note?: string;
}

export type ChangeKind =
  | "issue_added"
  | "issue_resolved"
  | "severity_up"
  | "severity_down"
  | "evidence_changed"
  | "script_added"
  | "script_removed"
  | "cookie_added"
  | "cookie_removed"
  | "policy_changed"
  | "policy_added"
  | "policy_removed"
  | "consent_changed";

export interface ChangeEvent {
  kind: ChangeKind;
  title: string;
  detail?: string;
  ruleId?: string;
  severity?: Severity;
  url?: string;
  /** Points this change took off (negative) or added to the score. */
  scoreImpact?: number;
  /** True for changes to findings themselves (what alerts care about). */
  compliance: boolean;
}

export interface ChangeSet {
  fromScanId: string;
  fromAt: string;
  toScanId: string;
  toAt: string;
  scoreBefore: number;
  scoreAfter: number;
  events: ChangeEvent[];
}

export interface ScanResult {
  url: string;
  finalUrl: string;
  domain: string;
  score: number;
  categoryScores: CategoryScore[];
  issues: Issue[];
  summary: ScanSummary;
}
