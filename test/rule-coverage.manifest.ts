export const EXPECTED_RULE_IDS = [
  "PRV-001", "PRV-002", "PRV-003", "PRV-004", "PRV-005", "PRV-006", "PRV-007", "PRV-008", "PRV-009", "PRV-010", "PRV-011", "PRV-012", "PRV-013",
  "CKE-001", "CKE-002", "CKE-003", "CKE-004", "CKE-005", "CKE-006", "CKE-007", "CKE-008", "CKE-010", "CKE-011", "CKE-009",
  "AI-001", "AI-002", "AI-003", "AI-004", "AI-005", "AI-006", "AI-007",
  "CON-001", "CON-002", "CON-003", "CON-004", "CON-005", "CON-006", "CON-007", "CON-008", "CON-009", "CON-010", "CON-011", "CON-012", "CON-013", "CON-014", "CON-015", "CON-016", "CON-017", "CON-018", "CON-019", "CON-020",
  "MKT-001", "MKT-002", "MKT-003", "MKT-004", "MKT-005", "MKT-006",
  "ACC-001", "ACC-002", "ACC-003", "ACC-004", "ACC-005", "ACC-006", "ACC-007", "ACC-008", "ACC-009", "ACC-010", "ACC-011", "ACC-012", "ACC-013", "ACC-014", "ACC-015",
  "KID-001", "KID-002", "KID-003", "KID-004",
  "UGC-001", "UGC-002", "UGC-003",
  "SEC-001", "SEC-002", "SEC-003", "SEC-004", "SEC-005", "SEC-006", "SEC-007", "SEC-008", "SEC-009", "SEC-010", "SEC-011", "SEC-012", "SEC-013", "SEC-014", "SEC-015", "SEC-016", "SEC-017", "SEC-018", "SEC-019", "SEC-020", "SEC-021", "SEC-030", "SEC-031", "SEC-032", "SEC-033", "SEC-034", "SEC-022", "SEC-023", "SEC-024", "SEC-025", "SEC-026", "SEC-027", "SEC-028", "SEC-029", "SEC-040", "SEC-035", "SEC-036", "SEC-037", "SEC-038", "SEC-039", "SEC-042", "SEC-043", "SEC-044", "SEC-045", "SEC-046",
  "PAY-001", "PAY-002", "PAY-003", "PAY-004", "PAY-005",
  "HLT-001", "HLT-002", "HLT-003",
  "IP-001", "IP-002", "IP-003", "IP-004", "IP-005",
  "PLT-001", "PLT-002",
  "EMP-001", "EMP-002", "EMP-003",
  "OPS-001", "OPS-002", "OPS-003", "OPS-004", "OPS-005",
] as const;

export type ExpectedRuleId = (typeof EXPECTED_RULE_IDS)[number];

export interface RuleCoverageEntry {
  positive: string | null;
  negative: string | null;
  untestableOffline?: string;
}

const fixtureTest = "finds natural issues on the bad shop that are absent from the good shop";

const testNames: Partial<Record<ExpectedRuleId, { positive: string; negative: string }>> = {
  "PRV-001": { positive: fixtureTest, negative: fixtureTest },
  "CON-001": { positive: fixtureTest, negative: fixtureTest },
  "CON-004": { positive: fixtureTest, negative: fixtureTest },
  "PRV-007": { positive: fixtureTest, negative: fixtureTest },
  "ACC-001": { positive: fixtureTest, negative: fixtureTest },
  "ACC-003": { positive: fixtureTest, negative: fixtureTest },
  "ACC-004": { positive: fixtureTest, negative: fixtureTest },
  "ACC-011": { positive: fixtureTest, negative: fixtureTest },
  "ACC-015": { positive: fixtureTest, negative: fixtureTest },
  "OPS-004": { positive: fixtureTest, negative: fixtureTest },
  "SEC-004": { positive: fixtureTest, negative: fixtureTest },
  "SEC-006": { positive: fixtureTest, negative: fixtureTest },
  "SEC-007": { positive: fixtureTest, negative: fixtureTest },
  "SEC-008": { positive: fixtureTest, negative: fixtureTest },
  "SEC-026": { positive: fixtureTest, negative: fixtureTest },
  "AI-006": { positive: "AI-006 flags an absolute accuracy claim", negative: "AI-006 ignores a qualified AI description" },
  "CON-008": { positive: "CON-008 flags a fee added at checkout", negative: "CON-008 ignores a price with included fees" },
  "CON-009": { positive: "CON-009 flags consumer prices shown plus VAT", negative: "CON-009 ignores consumer prices that include VAT" },
  "CON-011": { positive: "CON-011 flags a scarcity claim", negative: "CON-011 ignores ordinary stock information" },
  "CON-013": { positive: "CON-013 treats an unverifiable customer count as a review prompt", negative: "CON-013 ignores a non-numeric customer statement" },
  "CON-016": { positive: "CON-016 flags confirmshaming wording", negative: "CON-016 ignores a neutral dismissal" },
  "CON-018": { positive: "CON-018 flags a required checkout account", negative: "CON-018 ignores optional account registration" },
  "MKT-004": { positive: "MKT-004 flags a clinical efficacy claim", negative: "MKT-004 ignores ordinary product copy" },
  "IP-002": { positive: "IP-002 flags an asserted brand partnership", negative: "IP-002 ignores a product compatibility statement" },
  "PLT-002": { positive: "PLT-002 flags a guaranteed-income claim", negative: "PLT-002 ignores neutral program information" },
  "EMP-001": { positive: "EMP-001 flags age-coded job wording", negative: "EMP-001 ignores inclusive job wording" },
  "SEC-005": { positive: "SEC-005 flags a confirmed missing HSTS header but accepts a preloaded host", negative: "SEC-005 flags a confirmed missing HSTS header but accepts a preloaded host" },
  "PRV-004": { positive: "PRV-004 flags a real policy placeholder but not ordinary prose", negative: "PRV-004 flags a real policy placeholder but not ordinary prose" },
  "MKT-001": { positive: "MKT-001 flags a pre-ticked marketing box but not an organisation-name checkbox", negative: "MKT-001 flags a pre-ticked marketing box but not an organisation-name checkbox" },
  "PRV-006": { positive: "PRV-006 prompts when a detected service is not described but accepts a named provider", negative: "PRV-006 prompts when a detected service is not described but accepts a named provider" },
  "PRV-002": { positive: "PRV-002 treats a legal hub as a review item but accepts a direct homepage link", negative: "PRV-002 treats a legal hub as a review item but accepts a direct homepage link" },
  "SEC-013": { positive: "SEC-013 treats a public Firebase config as a review prompt, not a high-confidence secret", negative: "SEC-013 treats a public Firebase config as a review prompt, not a high-confidence secret" },
  "SEC-021": { positive: "SEC-021 ignores a documented stack trace but detects an exposed error page", negative: "SEC-021 ignores a documented stack trace but detects an exposed error page" },
  "PRV-011": { positive: "PRV-011 and CKE-005 remain review prompts when the linked privacy policy cannot be read", negative: "PRV-011 and CKE-005 remain review prompts when the linked privacy policy cannot be read" },
  "CKE-005": { positive: "PRV-011 and CKE-005 remain review prompts when the linked privacy policy cannot be read", negative: "PRV-011 and CKE-005 remain review prompts when the linked privacy policy cannot be read" },
  "PRV-005": { positive: "PRV-005 reports missing policy elements from supplied analysis and accepts a complete analysis", negative: "PRV-005 reports missing policy elements from supplied analysis and accepts a complete analysis" },
  "SEC-017": { positive: "SEC-017, SEC-018 and SEC-019 distinguish absent email records from configured records", negative: "SEC-017, SEC-018 and SEC-019 distinguish absent email records from configured records" },
  "SEC-018": { positive: "SEC-017, SEC-018 and SEC-019 distinguish absent email records from configured records", negative: "SEC-017, SEC-018 and SEC-019 distinguish absent email records from configured records" },
  "SEC-019": { positive: "SEC-017, SEC-018 and SEC-019 distinguish absent email records from configured records", negative: "SEC-017, SEC-018 and SEC-019 distinguish absent email records from configured records" },
  "CON-017": { positive: "CON-017 flags a pre-ticked paid add-on but ignores an unchecked option", negative: "CON-017 flags a pre-ticked paid add-on but ignores an unchecked option" },
  "CON-019": { positive: "CON-019 flags missing delivery terms but accepts a shipping page", negative: "CON-019 flags missing delivery terms but accepts a shipping page" },
  "CON-020": { positive: "CON-020 flags gift-card wording without expiry terms but accepts a clear no-expiry statement", negative: "CON-020 flags gift-card wording without expiry terms but accepts a clear no-expiry statement" },
  "CON-007": { positive: "CON-007 flags refund terms without a cancellation window but accepts a compliant window", negative: "CON-007 flags refund terms without a cancellation window but accepts a compliant window" },
  "CON-010": { positive: "CON-010 flags false urgency but ignores ordinary promotion wording", negative: "CON-010 flags false urgency but ignores ordinary promotion wording" },
  "CON-012": { positive: "CON-012 flags unverified testimonials but accepts a review process disclosure", negative: "CON-012 flags unverified testimonials but accepts a review process disclosure" },
  "PRV-013": { positive: "PRV-013 flags a missing overseas representative on a UK-facing scan", negative: "PRV-013 accepts a named representative in the privacy policy" },
  "EMP-003": { positive: "EMP-003 flags a missing modern slavery statement for a large business", negative: "EMP-003 accepts a linked modern slavery statement" },
  "SEC-001": { positive: "SEC-001 flags an invalid TLS certificate but accepts a healthy one", negative: "SEC-001 flags an invalid TLS certificate but accepts a healthy one" },
  "SEC-014": { positive: "SEC-014 reports mocked OSV vulnerabilities and accepts an unaffected version", negative: "SEC-014 reports mocked OSV vulnerabilities and accepts an unaffected version" },
  "SEC-025": { positive: "SEC-025 identifies a dangling DNS target and ignores a healthy subdomain", negative: "SEC-025 identifies a dangling DNS target and ignores a healthy subdomain" },
  "PRV-003": { positive: "PRV-003 flags an undated policy and accepts a current update", negative: "PRV-003 flags an undated policy and accepts a current update" },
  "PRV-008": { positive: "PRV-008 flags an unnecessary birth-date field and accepts a minimal signup", negative: "PRV-008 flags an unnecessary birth-date field and accepts a minimal signup" },
  "PRV-009": { positive: "PRV-009 flags a personal-data form without notice and accepts a nearby privacy notice", negative: "PRV-009 flags a personal-data form without notice and accepts a nearby privacy notice" },
  "PRV-010": { positive: "PRV-010 flags a sensitive health field without explicit consent", negative: "PRV-010 flags a sensitive health field without explicit consent" },
  "PRV-012": { positive: "PRV-012 flags a UK business policy without an ICO reference", negative: "PRV-012 flags a UK business policy without an ICO reference", },
  "CKE-004": { positive: "CKE-004 flags implied cookie consent but ignores terms consent", negative: "CKE-004 flags implied cookie consent but ignores terms consent" },
  "CKE-006": { positive: "CKE-006 flags an undisclosed tracking vendor in the cookie policy", negative: "CKE-006 flags an undisclosed tracking vendor in the cookie policy" },
  "CKE-007": { positive: "CKE-007 flags session replay on a form page", negative: "CKE-007 flags session replay on a form page" },
  "CKE-009": { positive: "CKE-009 flags canvas fingerprinting code and accepts ordinary analytics code", negative: "CKE-009 flags canvas fingerprinting code and accepts ordinary analytics code" },
  "AI-001": { positive: "AI-001 flags undisclosed questionnaire-reported AI use", negative: "AI-001 flags undisclosed questionnaire-reported AI use" },
  "AI-004": { positive: "AI-004 flags unlabelled generated media and accepts a disclosure", negative: "AI-004 flags unlabelled generated media and accepts a disclosure" },
  "AI-005": { positive: "AI-005 flags an AI vendor absent from the privacy policy", negative: "AI-005 flags an AI vendor absent from the privacy policy" },
  "AI-007": { positive: "AI-007 flags an automated decision without human review", negative: "AI-007 flags an automated decision without human review" },
  "CON-002": { positive: "CON-002 flags missing UK company particulars and accepts registration details", negative: "CON-002 flags missing UK company particulars and accepts registration details" },
  "CON-003": { positive: "CON-003 flags a VAT mention without a number and accepts a registration number", negative: "CON-003 flags a VAT mention without a number and accepts a registration number" },
  "CON-005": { positive: "CON-005 flags an unfair refund term and accepts a statutory-rights disclosure", negative: "CON-005 flags an unfair refund term and accepts a statutory-rights disclosure" },
  "CON-006": { positive: "CON-006 flags missing refund terms for a shop and accepts a refund policy", negative: "CON-006 flags missing refund terms for a shop and accepts a refund policy" },
  "SEC-003": { positive: "SEC-003 flags active mixed content and accepts HTTPS scripts", negative: "SEC-003 flags active mixed content and accepts HTTPS scripts" },
  "SEC-011": { positive: "SEC-011 flags a publicly served source map", negative: "SEC-011 flags a publicly served source map" },
  "SEC-012": { positive: "SEC-012 flags a referenced public bucket address", negative: "SEC-012 flags a referenced public bucket address" },
  "SEC-015": { positive: "SEC-015 flags a versioned server header and accepts a generic header", negative: "SEC-015 flags a versioned server header and accepts a generic header" },
  "SEC-016": { positive: "SEC-016 flags missing security.txt and accepts a present file", negative: "SEC-016 flags missing security.txt and accepts a present file" },
  "ACC-007": { positive: "ACC-007 flags a video without captions and accepts a captions track", negative: "ACC-007 flags a video without captions and accepts a captions track" },
  "ACC-008": { positive: "ACC-008 flags autoplay with sound and accepts muted autoplay", negative: "ACC-008 flags autoplay with sound and accepts muted autoplay" },
  "ACC-013": { positive: "ACC-013 flags disabled viewport zoom and accepts scalable viewport settings", negative: "ACC-013 flags disabled viewport zoom and accepts scalable viewport settings" },
  "ACC-014": { positive: "ACC-014 flags an own-site PDF and ignores an external PDF", negative: "ACC-014 flags an own-site PDF and ignores an external PDF" },
  "OPS-003": { positive: "OPS-003 flags a slow TTFB and accepts a fast response", negative: "OPS-003 flags a slow TTFB and accepts a fast response" },
  "OPS-005": { positive: "OPS-005 flags a failed homepage response and accepts HTTP 200", negative: "OPS-005 flags a failed homepage response and accepts HTTP 200" },
  "CON-014": { positive: "CON-014 flags subscription terms missing renewal and cancellation details", negative: "CON-014 flags subscription terms missing renewal and cancellation details" },
  "CON-015": { positive: "CON-015 flags a free trial without charge or reminder terms", negative: "CON-015 flags a free trial without charge or reminder terms" },
  "MKT-002": { positive: "MKT-002 flags text-message signup without consent wording", negative: "MKT-002 flags text-message signup without consent wording" },
  "MKT-003": { positive: "MKT-003 flags an affiliate link without disclosure", negative: "MKT-003 flags an affiliate link without disclosure" },
  "MKT-005": { positive: "MKT-005 flags an unsupported environmental claim and accepts certification", negative: "MKT-005 flags an unsupported environmental claim and accepts certification" },
  "ACC-005": { positive: "ACC-005 flags a page without a main landmark or skip link", negative: "ACC-005 flags a page without a main landmark or skip link" },
  "ACC-006": { positive: "ACC-006 flags removed keyboard focus and accepts visible focus styling", negative: "ACC-006 flags removed keyboard focus and accepts visible focus styling" },
  "ACC-010": { positive: "ACC-010 flags a CAPTCHA vendor and ignores a site without CAPTCHA", negative: "ACC-010 flags a CAPTCHA vendor and ignores a site without CAPTCHA" },
  "ACC-012": { positive: "ACC-012 flags an unnamed control and accepts labelled controls", negative: "ACC-012 flags an unnamed control and accepts labelled controls" },
  "KID-001": { positive: "KID-001 flags child-directed copy without age safeguards", negative: "KID-001 flags child-directed copy without age safeguards" },
  "KID-002": { positive: "KID-002 flags child-directed signup without parental consent", negative: "KID-002 flags child-directed signup without parental consent" },
  "KID-003": { positive: "KID-003 flags age-restricted goods without an age gate", negative: "KID-003 flags age-restricted goods without an age gate" },
  "KID-004": { positive: "KID-004 flags user content without reporting or moderation guidance", negative: "KID-004 flags user content without reporting or moderation guidance" },
  "UGC-001": { positive: "UGC-001 flags a community feature without content policy", negative: "UGC-001 flags a community feature without content policy" },
  "UGC-002": { positive: "UGC-002 flags US user content without a copyright complaint process", negative: "UGC-002 flags US user content without a copyright complaint process" },
  "SEC-002": { positive: "SEC-002 flags plain HTTP and accepts HTTPS", negative: "SEC-002 flags plain HTTP and accepts HTTPS" },
  "SEC-009": { positive: "SEC-009 flags a known example AWS key pattern but ignores ordinary code", negative: "SEC-009 flags a known example AWS key pattern but ignores ordinary code" },
  "SEC-010": { positive: "SEC-010 flags a linked exposed environment file when returned", negative: "SEC-010 flags a linked exposed environment file when returned" },
  "SEC-020": { positive: "SEC-020 flags a session cookie without security flags and accepts a hardened cookie", negative: "SEC-020 flags a session cookie without security flags and accepts a hardened cookie" },
  "SEC-022": { positive: "SEC-022 flags a public CDN script without SRI and accepts integrity metadata", negative: "SEC-022 flags a public CDN script without SRI and accepts integrity metadata" },
  "SEC-023": { positive: "SEC-023 flags a script from a known compromised CDN", negative: "SEC-023 flags a script from a known compromised CDN" },
  "SEC-024": { positive: "SEC-024 flags an unsigned JWT but accepts an ordinary public page", negative: "SEC-024 flags an unsigned JWT but accepts an ordinary public page" },
  "SEC-027": { positive: "SEC-027 flags a full external redirect URL and accepts a same-site path", negative: "SEC-027 flags a full external redirect URL and accepts a same-site path" },
  "SEC-028": { positive: "SEC-028 flags phone verification without bot protection", negative: "SEC-028 flags phone verification without bot protection" },
  "PAY-001": { positive: "PAY-001 flags direct card-number collection", negative: "PAY-001 flags direct card-number collection" },
  "PAY-002": { positive: "PAY-002 flags a payment provider alongside restricted product copy", negative: "PAY-002 flags a payment provider alongside restricted product copy" },
  "PAY-003": { positive: "PAY-003 flags investment claims without risk wording", negative: "PAY-003 flags investment claims without risk wording" },
  "PAY-004": { positive: "PAY-004 flags BNPL messaging without credit information", negative: "PAY-004 flags BNPL messaging without credit information" },
  "PAY-005": { positive: "PAY-005 flags paid prize-draw entry without a free route", negative: "PAY-005 flags paid prize-draw entry without a free route" },
  "HLT-001": { positive: "HLT-001 flags a medical claim made for a supplement", negative: "HLT-001 flags a medical claim made for a supplement" },
  "HLT-002": { positive: "HLT-002 flags health-data collection without explicit consent", negative: "HLT-002 flags health-data collection without explicit consent" },
  "HLT-003": { positive: "HLT-003 flags a telehealth feature without a medical disclaimer", negative: "HLT-003 flags a telehealth feature without a medical disclaimer" },
  "IP-001": { positive: "IP-001 flags an image served from a stock-library host", negative: "IP-001 flags an image served from a stock-library host" },
  "IP-003": { positive: "IP-003 flags a self-hosted commercial font declaration", negative: "IP-003 flags a self-hosted commercial font declaration" },
  "IP-004": { positive: "IP-004 flags a brand-containing domain but ignores a neutral domain", negative: "IP-004 flags a brand-containing domain but ignores a neutral domain" },
  "PLT-001": { positive: "PLT-001 flags an app link without policy and deletion information", negative: "PLT-001 flags an app link without policy and deletion information" },
  "EMP-002": { positive: "EMP-002 flags a job listing without pay information", negative: "EMP-002 flags a job listing without pay information" },
  "OPS-001": { positive: "OPS-001 flags broken policy links and accepts healthy pages", negative: "OPS-001 flags broken policy links and accepts healthy pages" },
};

const browserOnly = new Set<ExpectedRuleId>([
  "ACC-002", "ACC-009", "CKE-001", "CKE-002", "CKE-003", "CKE-008", "CKE-010", "CKE-011", "AI-002", "AI-003", "OPS-002",
]);
const repositoryOnly = new Set<ExpectedRuleId>([
  "MKT-006", "UGC-003", "SEC-030", "SEC-031", "SEC-032", "SEC-033", "SEC-034", "SEC-035", "SEC-036", "SEC-037", "SEC-038", "SEC-039", "SEC-042", "SEC-043", "SEC-044", "SEC-045", "SEC-046",
]);
const verifiedOnly = new Set<ExpectedRuleId>(["SEC-029", "SEC-040"]);
const noBuiltInDetector = new Set<ExpectedRuleId>(["IP-005"]);
function untestableReason(id: ExpectedRuleId): string | undefined {
  if (browserOnly.has(id)) return "Browser-only behavior or interaction cannot be observed in an offline fetch-only fixture.";
  if (repositoryOnly.has(id)) return "Requires the commercial GitHub repository integration; ruleApplies skips repo-method rules and repo.* detectors are not registered without that integration.";
  if (verifiedOnly.has(id)) return "Requires verified ownership and a verified-mode scan; passive fixtures cannot establish ownership.";
  if (noBuiltInDetector.has(id)) return "Defined for reference only: this package has no built-in ip.duplicate_content detector, so the rule never runs.";
  return undefined;
}

export const UNTESTABLE_OFFLINE = Object.fromEntries(
  EXPECTED_RULE_IDS.flatMap((id) => {
    const reason = untestableReason(id);
    return reason ? [[id, reason]] : [];
  }),
) as Partial<Record<ExpectedRuleId, string>>;

export const RULE_COVERAGE_MANIFEST = Object.fromEntries(
  EXPECTED_RULE_IDS.map((id) => {
    const tests = testNames[id];
    const untestableOffline = UNTESTABLE_OFFLINE[id];
    return [
      id,
      {
        positive: tests?.positive ?? null,
        negative: tests?.negative ?? null,
        ...(untestableOffline ? { untestableOffline } : {}),
      },
    ];
  }),
) as Record<ExpectedRuleId, RuleCoverageEntry>;
