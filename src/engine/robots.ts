import { ROBOTS_TOKEN } from "./net";

/**
 * Minimal robots.txt parser (RFC 9309). We obey the group for "looksclearbot" if
 * present, otherwise "*". Longest matching rule wins; Allow wins ties.
 */
export interface Robots {
  found: boolean;
  allowAll: boolean;
  crawlDelay?: number;
  sitemaps: string[];
  rules: { allow: boolean; pattern: string }[];
  /** The whole site is disallowed for us. */
  blocked: boolean;
}

export function parseRobots(txt: string | null): Robots {
  if (!txt) return { found: false, allowAll: true, sitemaps: [], rules: [], blocked: false };
  const groups: { agents: string[]; rules: Robots["rules"]; crawlDelay?: number }[] = [];
  const sitemaps: string[] = [];
  let current: (typeof groups)[number] | null = null;
  let lastWasAgent = false;

  for (const rawLine of txt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (key === "sitemap") {
      sitemaps.push(value);
      continue;
    }
    if (!current) continue;
    if (key === "allow" || key === "disallow") {
      if (key === "disallow" && value === "") continue; // empty disallow = allow all
      current.rules.push({ allow: key === "allow", pattern: value });
    } else if (key === "crawl-delay") {
      const n = Number(value);
      if (!Number.isNaN(n)) current.crawlDelay = n;
    }
  }

  const ours = groups.find((g) => g.agents.some((a) => [ROBOTS_TOKEN, "looksclear"].includes(a.replace(/\/.*$/, ""))));
  const star = groups.find((g) => g.agents.includes("*"));
  const group = ours ?? star;
  const rules = group?.rules ?? [];
  const robots: Robots = {
    found: true,
    allowAll: rules.length === 0,
    crawlDelay: group?.crawlDelay,
    sitemaps,
    rules,
    blocked: false,
  };
  robots.blocked = !isAllowed(robots, "/");
  return robots;
}

function patternToRegex(pattern: string): RegExp {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

export function isAllowed(robots: Robots, pathWithQuery: string): boolean {
  if (robots.allowAll) return true;
  let best: { allow: boolean; len: number } | null = null;
  for (const r of robots.rules) {
    if (patternToRegex(r.pattern).test(pathWithQuery)) {
      const len = r.pattern.length;
      if (!best || len > best.len || (len === best.len && r.allow)) best = { allow: r.allow, len };
    }
  }
  return best ? best.allow : true;
}
