import type { FineInfo, LawRef } from "../types";

/**
 * Reusable law references and officially published fine figures.
 *
 * Every figure here quotes primary legislation or the regulator's own page. When a law
 * changes, update the figure and its `checkedAt` date. `npm run rules:links` checks
 * every source URL still resolves.
 */

const CHECKED = "2026-11-24";

export const L = {
  // UK / EU data protection
  ukGdpr: { name: "UK GDPR", jurisdiction: "UK", url: "https://www.legislation.gov.uk/eur/2016/679/contents" },
  ukGdprArt13: { name: "UK GDPR", ref: "Art. 13–14 (right to be informed)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/eur/2016/679/article/13" },
  ukGdprArt9: { name: "UK GDPR", ref: "Art. 9 (special category data)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/eur/2016/679/article/9" },
  ukGdprArt17: { name: "UK GDPR", ref: "Art. 17 (right to erasure)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/eur/2016/679/article/17" },
  ukGdprArt22: { name: "UK GDPR", ref: "Arts 22A–22D (automated decisions, as amended by the Data (Use and Access) Act 2025)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/eur/2016/679/article/22A" },
  duaa: { name: "Data (Use and Access) Act 2025", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2025/18/contents" },
  ukGdprArt27: { name: "UK GDPR", ref: "Art. 27 (UK representative)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/eur/2016/679/article/27" },
  ukGdprArt5: { name: "UK GDPR", ref: "Art. 5(1)(c) (data minimisation)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/eur/2016/679/article/5" },
  ukGdprArt32: { name: "UK GDPR", ref: "Art. 32 (security of processing)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/eur/2016/679/article/32" },
  dpa2018: { name: "Data Protection Act 2018", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2018/12/contents" },
  icoFee: { name: "Data Protection (Charges and Information) Regulations 2018", jurisdiction: "UK", url: "https://ico.org.uk/for-organisations/data-protection-fee/" },
  icoInformed: { name: "ICO guidance: right to be informed", jurisdiction: "UK", url: "https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-be-informed/" },
  euGdpr: { name: "EU GDPR", ref: "Regulation (EU) 2016/679", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj" },
  euGdprArt13: { name: "EU GDPR", ref: "Art. 13–14", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj" },
  euGdprArt9: { name: "EU GDPR", ref: "Art. 9 (special category data)", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj" },
  euGdprArt27: { name: "EU GDPR", ref: "Art. 27 (EU representative)", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj" },
  euGdprArt22: { name: "EU GDPR", ref: "Art. 22 (automated decisions)", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj" },
  euGdprArt32: { name: "EU GDPR", ref: "Art. 32 (security of processing)", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj" },

  // US privacy
  ccpa: { name: "California Consumer Privacy Act (as amended by CPRA)", jurisdiction: "US-STATE", url: "https://oag.ca.gov/privacy/ccpa" },
  ccpa135: { name: "Cal. Civ. Code §1798.135 (opt-out links)", jurisdiction: "US-STATE", url: "https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?sectionNum=1798.135.&lawCode=CIV" },
  cppaRegs: { name: "CPPA regulations (incl. Global Privacy Control)", jurisdiction: "US-STATE", url: "https://cppa.ca.gov/regulations/" },
  gpc: { name: "Global Privacy Control specification", jurisdiction: "US-STATE", url: "https://globalprivacycontrol.org/" },
  cipa: { name: "California Invasion of Privacy Act, Penal Code §631", jurisdiction: "US-STATE", url: "https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?sectionNum=631.&lawCode=PEN" },
  mhmda: { name: "Washington My Health My Data Act", jurisdiction: "US-STATE", url: "https://www.atg.wa.gov/protecting-washingtonians-personal-health-data-and-privacy" },
  hipaa: { name: "HIPAA (HHS guidance)", jurisdiction: "US", url: "https://www.hhs.gov/hipaa/for-professionals/index.html" },
  ftcHbnr: { name: "FTC Health Breach Notification Rule, 16 CFR 318", jurisdiction: "US", url: "https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-318" },

  // Cookies
  pecr: { name: "Privacy and Electronic Communications Regulations 2003", ref: "reg. 6", jurisdiction: "UK", url: "https://www.legislation.gov.uk/uksi/2003/2426/regulation/6" },
  pecr22: { name: "PECR 2003", ref: "reg. 22 (email marketing)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/uksi/2003/2426/regulation/22" },
  icoCookies: { name: "ICO guidance on storage and access technologies (cookies)", jurisdiction: "UK", url: "https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/what-are-the-pecr-rules/" },
  icoCookieExceptions: { name: "ICO guidance: exceptions to the cookie consent rule (PECR Sch. A1)", jurisdiction: "UK", url: "https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/what-are-the-exceptions/" },
  eprivacy: { name: "ePrivacy Directive 2002/58/EC", ref: "Art. 5(3)", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/dir/2002/58/oj" },

  // AI
  euAiAct: { name: "EU AI Act, Regulation (EU) 2024/1689", ref: "Art. 50 (transparency)", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/reg/2024/1689/oj" },
  ftcAiClaims: { name: "FTC: artificial intelligence guidance and enforcement (incl. Operation AI Comply)", jurisdiction: "US", url: "https://www.ftc.gov/industry/technology/artificial-intelligence" },
  ftcAct: { name: "FTC Act §5 (unfair or deceptive practices)", jurisdiction: "US", url: "https://www.ftc.gov/legal-library/browse/statutes/federal-trade-commission-act" },
  caBotAct: { name: "California B&P Code §17940 (bot disclosure)", jurisdiction: "US-STATE", url: "https://leginfo.legislature.ca.gov/faces/codes_displayText.xhtml?division=7.&chapter=6.&lawCode=BPC&part=3." },
  utahAi: { name: "Utah Artificial Intelligence Policy Act (SB 149, 2024)", jurisdiction: "US-STATE", url: "https://le.utah.gov/~2024/bills/static/SB0149.html" },
  caSb243: { name: "California SB 243 (companion chatbots)", jurisdiction: "US-STATE", url: "https://leginfo.legislature.ca.gov/faces/billNavClient.xhtml?bill_id=202520260SB243" },
  icoAi: { name: "ICO guidance on AI and data protection", jurisdiction: "UK", url: "https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/artificial-intelligence/" },

  // Consumer
  ecommRegs: { name: "Electronic Commerce (EC Directive) Regulations 2002", ref: "reg. 6", jurisdiction: "UK", url: "https://www.legislation.gov.uk/uksi/2002/2013/regulation/6" },
  ccr2013: { name: "Consumer Contracts (Information, Cancellation and Additional Charges) Regulations 2013", jurisdiction: "UK", url: "https://www.legislation.gov.uk/uksi/2013/3134/contents" },
  ccr2013reg40: { name: "Consumer Contracts Regulations 2013", ref: "reg. 40 (additional payments)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/uksi/2013/3134/regulation/40" },
  ccr2013reg29: { name: "Consumer Contracts Regulations 2013", ref: "reg. 29–31 (14-day cancellation)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/uksi/2013/3134/regulation/29" },
  cra2015Part2: { name: "Consumer Rights Act 2015", ref: "Part 2 (unfair terms)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2015/15/part/2" },
  cra2015s65: { name: "Consumer Rights Act 2015", ref: "s.65 (negligence liability)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2015/15/section/65" },
  tradingDisclosures: { name: "Company, LLP and Business (Names and Trading Disclosures) Regulations 2015", ref: "reg. 24–25", jurisdiction: "UK", url: "https://www.legislation.gov.uk/uksi/2015/17/contents" },
  dmcc: { name: "Digital Markets, Competition and Consumers Act 2024", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2024/13/contents" },
  dmccSch20: { name: "DMCC Act 2024", ref: "Sch. 20 (banned practices)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2024/13/schedule/20" },
  dmccSubs: { name: "DMCC Act 2024", ref: "Part 4, Ch. 2 (subscription contracts; not yet in force, expected January 2027)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2024/13/part/4/chapter/2" },
  priceMarking: { name: "Price Marking Order 2004", jurisdiction: "UK", url: "https://www.legislation.gov.uk/uksi/2004/102/contents" },
  cmaFakeReviews: { name: "CMA guidance on fake reviews (CMA208)", jurisdiction: "UK", url: "https://www.gov.uk/government/publications/fake-reviews-cma208" },
  cmaOca: { name: "CMA: Online Choice Architecture", jurisdiction: "UK", url: "https://www.gov.uk/government/publications/online-choice-architecture-how-digital-design-can-harm-competition-and-consumers" },
  euUctd: { name: "EU Consumer Rights Directive 2011/83/EU", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/dir/2011/83/oj" },
  euUcpd: { name: "EU Unfair Commercial Practices Directive 2005/29/EC", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/dir/2005/29/oj" },
  euEcommerce: { name: "EU E-Commerce Directive 2000/31/EC", ref: "Art. 5", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/dir/2000/31/oj" },
  ftcReviews: { name: "FTC Rule on Consumer Reviews and Testimonials, 16 CFR 465", jurisdiction: "US", url: "https://www.ecfr.gov/current/title-16/chapter-I/subchapter-D/part-465" },
  ftcEndorse: { name: "FTC Endorsement Guides, 16 CFR 255", jurisdiction: "US", url: "https://www.ecfr.gov/current/title-16/chapter-I/subchapter-B/part-255" },
  ftcFees: { name: "FTC Rule on Unfair or Deceptive Fees, 16 CFR 464", jurisdiction: "US", url: "https://www.ecfr.gov/current/title-16/chapter-I/subchapter-D/part-464" },
  ftcDarkPatterns: { name: "FTC staff report: Bringing Dark Patterns to Light", jurisdiction: "US", url: "https://www.ftc.gov/reports/bringing-dark-patterns-light" },
  rosca: { name: "Restore Online Shoppers' Confidence Act (ROSCA)", jurisdiction: "US", url: "https://www.ftc.gov/legal-library/browse/statutes/restore-online-shoppers-confidence-act" },
  caArl: { name: "California Automatic Renewal Law, B&P Code §17600 et seq.", jurisdiction: "US-STATE", url: "https://leginfo.legislature.ca.gov/faces/codes_displayText.xhtml?lawCode=BPC&division=7.&title=&part=3.&chapter=1.&article=9." },
  regEGiftCards: { name: "Regulation E gift card rules, 12 CFR 1005.20", jurisdiction: "US", url: "https://www.ecfr.gov/current/title-12/chapter-X/part-1005/subpart-A/section-1005.20" },

  // Marketing
  canSpam: { name: "CAN-SPAM Act (FTC compliance guide)", jurisdiction: "US", url: "https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business" },
  tcpa: { name: "Telephone Consumer Protection Act, 47 U.S.C. §227", jurisdiction: "US", url: "https://www.law.cornell.edu/uscode/text/47/227" },
  capCode: { name: "UK CAP Code (non-broadcast advertising)", jurisdiction: "UK", url: "https://www.asa.org.uk/codes-and-rulings/advertising-codes/non-broadcast-code.html" },
  asaAffiliate: { name: "ASA advice: affiliate marketing", jurisdiction: "UK", url: "https://www.asa.org.uk/advice-online/affiliate-marketing.html" },
  amazonAssoc: { name: "Amazon Associates Program Operating Agreement", jurisdiction: "US", url: "https://affiliate-program.amazon.com/help/operating/agreement" },
  greenClaims: { name: "CMA Green Claims Code", jurisdiction: "UK", url: "https://www.gov.uk/government/publications/green-claims-code-making-environmental-claims" },
  euEcgt: { name: "EU Empowering Consumers for the Green Transition Directive 2024/825", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/dir/2024/825/oj" },
  ftcGreen: { name: "FTC Green Guides, 16 CFR 260", jurisdiction: "US", url: "https://www.ecfr.gov/current/title-16/chapter-I/subchapter-B/part-260" },

  // Accessibility
  wcag22: { name: "WCAG 2.2", jurisdiction: "INTL", url: "https://www.w3.org/TR/WCAG22/" },
  equalityAct: { name: "Equality Act 2010", ref: "s.20 and s.29 (services, reasonable adjustments)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2010/15/section/29" },
  ada: { name: "ADA Title III — DOJ web accessibility guidance", jurisdiction: "US", url: "https://www.ada.gov/resources/web-guidance/" },
  eaa: { name: "European Accessibility Act, Directive (EU) 2019/882", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/dir/2019/882/oj" },

  // Children
  coppa: { name: "COPPA Rule, 16 CFR 312", jurisdiction: "US", url: "https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-312" },
  childrensCode: { name: "ICO Age Appropriate Design Code (Children's Code)", jurisdiction: "UK", url: "https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/" },
  osa: { name: "Online Safety Act 2023", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2023/50/contents" },
  ofcomOsa: { name: "Ofcom: Online Safety codes and guidance", jurisdiction: "UK", url: "https://www.ofcom.org.uk/online-safety" },
  licensingAct: { name: "Licensing Act 2003 (sale of alcohol to children)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2003/17/contents" },
  offensiveWeapons: { name: "Offensive Weapons Act 2019 (remote sale of knives)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2019/17/contents" },
  euDsa: { name: "EU Digital Services Act, Regulation (EU) 2022/2065", ref: "Art. 16 (notice and action)", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/reg/2022/2065/oj" },
  dmca512: { name: "DMCA safe harbour, 17 U.S.C. §512", jurisdiction: "US", url: "https://www.law.cornell.edu/uscode/text/17/512" },
  dmcaAgent: { name: "US Copyright Office DMCA designated agent directory", jurisdiction: "US", url: "https://www.copyright.gov/dmca-directory/" },

  // Security
  ftcSafeguards: { name: "FTC Safeguards Rule, 16 CFR 314", jurisdiction: "US", url: "https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-314" },
  owaspHeaders: { name: "OWASP Secure Headers Project", jurisdiction: "INTL", url: "https://owasp.org/www-project-secure-headers/" },
  rfc9116: { name: "RFC 9116 (security.txt)", jurisdiction: "INTL", url: "https://www.rfc-editor.org/rfc/rfc9116" },
  ncscEmail: { name: "NCSC email security and anti-spoofing", jurisdiction: "UK", url: "https://www.ncsc.gov.uk/collection/email-security-and-anti-spoofing" },
  googleSenders: { name: "Google email sender guidelines", jurisdiction: "US", url: "https://support.google.com/a/answer/81126" },
  osv: { name: "OSV vulnerability database", jurisdiction: "INTL", url: "https://osv.dev" },

  // Application security standards
  owaspAccess: { name: "OWASP Top 10: Broken Access Control", jurisdiction: "INTL", url: "https://owasp.org/Top10/A01_2021-Broken_Access_Control/" },
  owaspAuth: { name: "OWASP Top 10: Identification and Authentication Failures", jurisdiction: "INTL", url: "https://owasp.org/Top10/A07_2021-Identification_and_Authentication_Failures/" },
  owaspIntegrity: { name: "OWASP Top 10: Software and Data Integrity Failures", jurisdiction: "INTL", url: "https://owasp.org/Top10/A08_2021-Software_and_Data_Integrity_Failures/" },
  owaspInsecureDesign: { name: "OWASP Top 10: Insecure Design", jurisdiction: "INTL", url: "https://owasp.org/Top10/A04_2021-Insecure_Design/" },
  owaspMisconfig: { name: "OWASP Top 10: Security Misconfiguration", jurisdiction: "INTL", url: "https://owasp.org/Top10/A05_2021-Security_Misconfiguration/" },
  owaspSsrf: { name: "OWASP SSRF Prevention Cheat Sheet", jurisdiction: "INTL", url: "https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html" },
  owaspRedirects: { name: "OWASP Unvalidated Redirects and Forwards Cheat Sheet", jurisdiction: "INTL", url: "https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html" },
  owaspJwt: { name: "OWASP JSON Web Token Cheat Sheet", jurisdiction: "INTL", url: "https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_for_Java_Cheat_Sheet.html" },
  owaspForgotPassword: { name: "OWASP Forgot Password Cheat Sheet", jurisdiction: "INTL", url: "https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html" },
  owaspAuthCheat: { name: "OWASP Authentication Cheat Sheet", jurisdiction: "INTL", url: "https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html" },
  owaspPathTraversal: { name: "OWASP: Path Traversal", jurisdiction: "INTL", url: "https://owasp.org/www-community/attacks/Path_Traversal" },
  owaspBusinessLogic: { name: "OWASP: Business logic vulnerabilities", jurisdiction: "INTL", url: "https://owasp.org/www-community/vulnerabilities/Business_logic_vulnerability" },
  owaspClickjacking: { name: "OWASP Clickjacking Defense Cheat Sheet", jurisdiction: "INTL", url: "https://cheatsheetseries.owasp.org/cheatsheets/Clickjacking_Defense_Cheat_Sheet.html" },
  mdnSri: { name: "MDN: Subresource Integrity", jurisdiction: "INTL", url: "https://developer.mozilla.org/en-US/docs/Web/Security/Subresource_Integrity" },
  mdnTakeover: { name: "MDN: Subdomain takeovers", jurisdiction: "INTL", url: "https://developer.mozilla.org/en-US/docs/Web/Security/Subdomain_takeovers" },
  canITakeOver: { name: "can-i-take-over-xyz (service fingerprints)", jurisdiction: "INTL", url: "https://github.com/EdOverflow/can-i-take-over-xyz" },
  polyfillAttack: { name: "Sansec: polyfill.io supply chain attack (2024)", jurisdiction: "INTL", url: "https://sansec.io/research/polyfill-supply-chain-attack" },
  smsPumping: { name: "Twilio: preventing SMS pumping / toll fraud", jurisdiction: "INTL", url: "https://www.twilio.com/docs/verify/preventing-toll-fraud" },
  nextMiddlewareCve: { name: "CVE-2025-29927 (Next.js middleware bypass via header)", jurisdiction: "INTL", url: "https://nvd.nist.gov/vuln/detail/CVE-2025-29927" },
  supabaseRls: { name: "Supabase: Row Level Security", jurisdiction: "INTL", url: "https://supabase.com/docs/guides/database/postgres/row-level-security" },
  firebaseRules: { name: "Firebase: fix insecure security rules", jurisdiction: "INTL", url: "https://firebase.google.com/docs/rules/insecure-rules" },

  // Payments / finance
  pciDss: { name: "PCI DSS (PCI Security Standards Council)", jurisdiction: "INTL", url: "https://www.pcisecuritystandards.org/document_library/" },
  stripeRestricted: { name: "Stripe restricted businesses list", jurisdiction: "US", url: "https://stripe.com/legal/restricted-businesses" },
  fsma21: { name: "Financial Services and Markets Act 2000", ref: "s.21 (financial promotions)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2000/8/section/21" },
  fcaFinprom: { name: "FCA: financial promotions and adverts", jurisdiction: "UK", url: "https://www.fca.org.uk/firms/financial-promotions-adverts" },
  fcaConc3: { name: "FCA Handbook CONC 3 (credit promotions)", jurisdiction: "UK", url: "https://www.handbook.fca.org.uk/handbook/CONC/3/" },
  gamblingAct: { name: "Gambling Act 2005", ref: "s.14 and Sch. 2 (lotteries, free draws)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2005/19/section/14" },

  // Health
  capHealth: { name: "CAP Code section 12 (medicines, medical devices, health)", jurisdiction: "UK", url: "https://www.asa.org.uk/type/non_broadcast/code_section/12.html" },
  fdaStructure: { name: "FDA structure/function claims", jurisdiction: "US", url: "https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/structurefunction-claims" },
  ftcHealth: { name: "FTC Health Products Compliance Guidance", jurisdiction: "US", url: "https://www.ftc.gov/business-guidance/resources/health-products-compliance-guidance" },

  // IP
  cdpa: { name: "Copyright, Designs and Patents Act 1988", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/1988/48/contents" },
  usCopyright: { name: "US Copyright Act, 17 U.S.C. §106", jurisdiction: "US", url: "https://www.law.cornell.edu/uscode/text/17/106" },
  tma1994: { name: "Trade Marks Act 1994", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/1994/26/contents" },
  lanham: { name: "Lanham Act, 15 U.S.C. §1125 (false endorsement, cybersquatting)", jurisdiction: "US", url: "https://www.law.cornell.edu/uscode/text/15/1125" },

  // Platforms
  appleGuidelines: { name: "Apple App Review Guidelines 5.1.1", jurisdiction: "US", url: "https://developer.apple.com/app-store/review/guidelines/#data-collection-and-storage" },
  playDeletion: { name: "Google Play account deletion requirements", jurisdiction: "US", url: "https://support.google.com/googleplay/android-developer/answer/13327111" },
  playDataSafety: { name: "Google Play Data safety section", jurisdiction: "US", url: "https://support.google.com/googleplay/android-developer/answer/10787469" },
  googleAds: { name: "Google Ads policies", jurisdiction: "US", url: "https://support.google.com/adspolicy/answer/6008942" },
  metaAds: { name: "Meta Advertising Standards", jurisdiction: "US", url: "https://transparency.meta.com/policies/ad-standards/" },

  // Employment
  equalityActEmployment: { name: "Equality Act 2010", ref: "s.39 (employees and applicants)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2010/15/section/39" },
  eeoc: { name: "EEOC: prohibited employment policies and practices", jurisdiction: "US", url: "https://www.eeoc.gov/prohibited-employment-policiespractices" },
  caPayTransparency: { name: "California Labor Code §432.3 (pay scales in job postings)", jurisdiction: "US-STATE", url: "https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=LAB&sectionNum=432.3" },
  coPayTransparency: { name: "Colorado Equal Pay for Equal Work Act", jurisdiction: "US-STATE", url: "https://cdle.colorado.gov/equal-pay-for-equal-work-act" },
  euPayTransparency: { name: "EU Pay Transparency Directive (EU) 2023/970", jurisdiction: "EU", url: "https://eur-lex.europa.eu/eli/dir/2023/970/oj" },
  modernSlavery: { name: "Modern Slavery Act 2015", ref: "s.54 (transparency in supply chains)", jurisdiction: "UK", url: "https://www.legislation.gov.uk/ukpga/2015/30/section/54" },
} satisfies Record<string, LawRef>;

/** Official maximum fine figures, quoted from primary legislation. */
export const FINES = {
  ukGdpr: {
    text: "Up to £17.5 million or 4% of total worldwide annual turnover, whichever is higher (higher maximum).",
    sourceUrl: "https://www.legislation.gov.uk/ukpga/2018/12/section/157",
    checkedAt: CHECKED,
  },
  pecr: {
    text: "Since 5 February 2026, up to £17.5 million or 4% of total worldwide annual turnover, whichever is higher, for breaches of the cookie and electronic marketing rules (PECR as amended by the Data (Use and Access) Act 2025). Previously capped at £500,000.",
    sourceUrl: "https://ico.org.uk/about-the-ico/media-centre/news-and-blogs/2026/02/statement-on-the-commencement-of-the-data-use-and-access-act-duaa/",
    checkedAt: CHECKED,
  },
  ukGdprStandard: {
    text: "Up to £8.7 million or 2% of total worldwide annual turnover, whichever is higher (standard maximum).",
    sourceUrl: "https://www.legislation.gov.uk/ukpga/2018/12/section/157",
    checkedAt: CHECKED,
  },
  euGdpr: {
    text: "Up to €20 million or 4% of total worldwide annual turnover, whichever is higher (Art. 83(5)).",
    sourceUrl: "https://eur-lex.europa.eu/eli/reg/2016/679/oj",
    checkedAt: CHECKED,
  },
  euAiActTransparency: {
    text: "Up to €15 million or 3% of total worldwide annual turnover, whichever is higher (Art. 99(4)).",
    sourceUrl: "https://eur-lex.europa.eu/eli/reg/2024/1689/oj",
    checkedAt: CHECKED,
  },
  dmcc: {
    text: "The CMA can directly fine up to 10% of global turnover for breaches of consumer protection law (DMCC Act 2024, Part 3).",
    sourceUrl: "https://www.legislation.gov.uk/ukpga/2024/13/contents",
    checkedAt: CHECKED,
  },
  tcpa: {
    text: "Statutory damages of $500 per violation, up to $1,500 per violation if wilful or knowing (47 U.S.C. §227(b)(3)).",
    sourceUrl: "https://www.law.cornell.edu/uscode/text/47/227",
    checkedAt: CHECKED,
  },
  osa: {
    text: "Ofcom can fine up to £18 million or 10% of qualifying worldwide revenue, whichever is greater (Online Safety Act 2023, Sch. 13).",
    sourceUrl: "https://www.legislation.gov.uk/ukpga/2023/50/schedule/13",
    checkedAt: CHECKED,
  },
} satisfies Record<string, FineInfo>;
