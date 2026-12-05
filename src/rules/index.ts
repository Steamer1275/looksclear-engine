import type { CategoryId, Rule } from "../types";
import { aiRules, consumerRules } from "./ai-consumer";
import { accessibilityRules, childrenRules, marketingRules, ugcRules } from "./marketing-access";
import { employmentRules, healthRules, ipRules, paymentRules, platformRules, siteHealthRules } from "./other";
import { cookieRules, privacyRules } from "./privacy";
import { appsecRules } from "./appsec";
import { securityRules } from "./security";

/** The full rule library, in display order. */
export const RULES: Rule[] = [
  ...privacyRules,
  ...cookieRules,
  ...aiRules,
  ...consumerRules,
  ...marketingRules,
  ...accessibilityRules,
  ...childrenRules,
  ...ugcRules,
  ...securityRules,
  ...appsecRules,
  ...paymentRules,
  ...healthRules,
  ...ipRules,
  ...platformRules,
  ...employmentRules,
  ...siteHealthRules,
];

export const RULES_BY_ID: Record<string, Rule> = Object.fromEntries(RULES.map((r) => [r.id, r]));

export const CATEGORIES: { id: CategoryId; label: string; letter: string; short: string }[] = [
  { id: "privacy", label: "Privacy & data protection", letter: "A", short: "Privacy" },
  { id: "cookies", label: "Cookies & tracking", letter: "B", short: "Cookies" },
  { id: "ai", label: "AI use & transparency", letter: "C", short: "AI" },
  { id: "consumer", label: "Consumer protection & e-commerce", letter: "D", short: "Consumer" },
  { id: "marketing", label: "Marketing, email & SMS", letter: "E", short: "Marketing" },
  { id: "accessibility", label: "Accessibility", letter: "F", short: "Accessibility" },
  { id: "children", label: "Children & age", letter: "G", short: "Children" },
  { id: "ugc", label: "User-generated content", letter: "H", short: "UGC" },
  { id: "security", label: "Security & data exposure", letter: "I", short: "Security" },
  { id: "payments", label: "Payments & financial", letter: "J", short: "Payments" },
  { id: "health", label: "Health & regulated claims", letter: "K", short: "Health" },
  { id: "ip", label: "Intellectual property", letter: "L", short: "IP" },
  { id: "platform", label: "App store & platform rules", letter: "M", short: "Platforms" },
  { id: "employment", label: "Employment", letter: "N", short: "Employment" },
  { id: "site_health", label: "Site health", letter: "O", short: "Site health" },
];

export const CATEGORY_LABEL: Record<CategoryId, string> = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label])) as Record<CategoryId, string>;
