import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { DETECTORS } from "../src/detectors";
import { allowsUnsafeInlineAndEval, MAX_CSP_LENGTH, parseCsp } from "../src/engine/csp";
import { RULES } from "../src/rules";

const SEC_004 = RULES.find((rule) => rule.id === "SEC-004")!;

function runSec004(headers: Record<string, string>) {
  const context = {
    target: new URL("https://shop.example/"),
    isLocal: false,
    home: { finalUrl: "https://shop.example/", headers, meta: {} },
  };
  return DETECTORS[SEC_004.detection.detector](context as never, SEC_004);
}

/** Times one call. The previous regular expressions took about 76 s on 1 MiB of "script-src". */
function timed<T>(work: () => T): { result: T; ms: number } {
  const started = performance.now();
  const result = work();
  return { result, ms: performance.now() - started };
}

/**
 * The check this parser replaced. Kept only to show both give the same answer on
 * well-formed policies; it backtracks badly and must never see untrusted input.
 */
function previousCheck(csp: string): boolean {
  return /script-src[^;]*'unsafe-eval'/i.test(csp) && /script-src[^;]*'unsafe-inline'/i.test(csp) && !/'nonce-|'strict-dynamic'/i.test(csp);
}

describe("CSP parsing", () => {
  it("splits directives, lowercases names and keeps source expressions in order", () => {
    expect(parseCsp("Default-Src 'self';  SCRIPT-SRC\t'self'  https://cdn.example ;; img-src *")).toEqual([
      { name: "default-src", values: ["'self'"] },
      { name: "script-src", values: ["'self'", "https://cdn.example"] },
      { name: "img-src", values: ["*"] },
    ]);
  });

  it("flattens several policies joined with commas", () => {
    expect(parseCsp("default-src 'self', script-src 'none'").map((d) => d.name)).toEqual(["default-src", "script-src"]);
  });

  it("returns no directives for empty or separator-only input", () => {
    expect(parseCsp("")).toEqual([]);
    expect(parseCsp(" ;, ; \t\n,")).toEqual([]);
  });

  it("reads at most MAX_CSP_LENGTH characters", () => {
    const header = `script-src 'self'; ${"x".repeat(MAX_CSP_LENGTH)}; object-src 'none'`;
    expect(parseCsp(header).map((d) => d.name)).not.toContain("object-src");
  });
});

describe("weak script policy check", () => {
  it.each([
    ["default-src 'self'", false],
    ["script-src 'self' 'unsafe-inline' 'unsafe-eval'", true],
    ["SCRIPT-SRC 'UNSAFE-INLINE' 'UNSAFE-EVAL'", true],
    ["script-src\t'unsafe-inline'\t'unsafe-eval'", true],
    ["script-src https: 'unsafe-inline' 'unsafe-eval' blob: data:; object-src 'none'; base-uri 'self'", true],
    ["upgrade-insecure-requests; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.example", true],
    ["script-src-elem 'unsafe-inline'; script-src 'unsafe-eval'", true],
    ["script-src-attr 'unsafe-inline'; script-src 'unsafe-eval'", true],
    ["script-src 'self' 'unsafe-inline' 'unsafe-eval' 'sha256-abc='", true],
    ["script-src 'self' 'unsafe-eval'", false],
    ["script-src 'self' 'unsafe-inline'", false],
    ["default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'unsafe-inline'", false],
    ["default-src 'unsafe-inline' 'unsafe-eval'", false],
    ["script-src 'unsafe-inline' 'unsafe-eval' 'nonce-r4nd0m'", false],
    ["script-src 'unsafe-inline' 'unsafe-eval' 'NONCE-R4ND0M'", false],
    ["script-src 'unsafe-inline' 'unsafe-eval' 'strict-dynamic'", false],
    ["script-src 'unsafe-inline' 'unsafe-eval'; style-src 'nonce-r4nd0m'", false],
  ])("%s -> %s, the same answer as the previous check", (csp, expected) => {
    expect(allowsUnsafeInlineAndEval(csp)).toBe(expected);
    expect(previousCheck(csp)).toBe(expected);
  });

  it.each([
    ["a script-src substring inside another directive's value", "default-src 'self'; report-uri /csp?script-src 'unsafe-inline' 'unsafe-eval'"],
    ["keywords split across policies by a comma", "script-src 'unsafe-eval', default-src 'unsafe-inline'"],
    ["keywords glued together, which browsers ignore as invalid", "script-src 'unsafe-eval''unsafe-inline'"],
    ["unterminated quotes", "script-src 'unsafe-inline 'unsafe-eval"],
    ["a control character in the directive name", "\u0000script-src 'unsafe-inline' 'unsafe-eval'"],
  ])("does not treat %s as a weak script policy", (_label, csp) => {
    expect(allowsUnsafeInlineAndEval(csp)).toBe(false);
  });
});

describe("weak script policy check on adversarial headers", () => {
  const atLimit = (unit: string) => unit.repeat(Math.ceil(MAX_CSP_LENGTH / unit.length)).slice(0, MAX_CSP_LENGTH);
  const oneMiB = (unit: string) => unit.repeat(Math.ceil((1024 * 1024) / unit.length));

  it.each([
    // The inputs CodeQL's js/polynomial-redos alert describes: "script-src" repeated with no semicolon.
    ["CodeQL witness at the header limit", atLimit("script-src")],
    ["CodeQL witness at 1 MiB", oneMiB("script-src")],
    ["repeated script-src with a quote", oneMiB("script-src '")],
    ["repeated partial keyword", oneMiB("script-src 'unsafe-eva")],
    ["repeated nonce prefix", oneMiB("'nonce")],
    ["only semicolons", oneMiB(";")],
    ["only commas", oneMiB(",")],
    ["only spaces", oneMiB(" ")],
    ["only tabs and form feeds", oneMiB("\t\f")],
    ["only quotes", oneMiB("'")],
    ["one huge directive value", `script-src ${"a".repeat(1024 * 1024)}`],
    ["non-ASCII and NUL characters", oneMiB("script-src\u0000é ")],
  ])("%s finishes quickly and is not flagged", (_label, header) => {
    const { result, ms } = timed(() => allowsUnsafeInlineAndEval(header));
    expect(result).toBe(false);
    expect(ms).toBeLessThan(250);
  });

  it("still finds a weak policy at the start of a header padded to 1 MiB", () => {
    const header = `script-src 'unsafe-inline' 'unsafe-eval'; ${oneMiB("img-src * ;")}`;
    const { result, ms } = timed(() => allowsUnsafeInlineAndEval(header));
    expect(result).toBe(true);
    expect(ms).toBeLessThan(250);
  });

  it("ignores directives past MAX_CSP_LENGTH, which the engine's HTTP client never receives", () => {
    const header = `${"x".repeat(MAX_CSP_LENGTH)}; script-src 'unsafe-inline' 'unsafe-eval'`;
    expect(allowsUnsafeInlineAndEval(header)).toBe(false);
  });
});

describe("SEC-004 weak CSP finding", () => {
  it("reports a policy that allows both 'unsafe-inline' and 'unsafe-eval' with the same rule, severity and wording", async () => {
    const csp = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.example";
    const findings = await runSec004({ "content-security-policy": csp });
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      ruleId: "SEC-004",
      severity: "low",
      note: "A CSP is present but weak.",
      evidence: [{ url: "https://shop.example/", snippet: csp.slice(0, 200), detail: "CSP allows both 'unsafe-inline' and 'unsafe-eval' scripts, which removes most of its protection." }],
    });
  });

  it("accepts a nonce-based policy and an ordinary strict policy", async () => {
    expect(await runSec004({ "content-security-policy": "script-src 'unsafe-inline' 'unsafe-eval' 'nonce-r4nd0m'" })).toEqual([]);
    expect(await runSec004({ "content-security-policy": "default-src 'self'" })).toEqual([]);
  });

  it("handles the CodeQL witness header at the header limit without a finding or a stall", async () => {
    const started = performance.now();
    const findings = await runSec004({ "content-security-policy": "script-src".repeat(Math.floor(MAX_CSP_LENGTH / 10)) });
    expect(findings).toEqual([]);
    expect(performance.now() - started).toBeLessThan(250);
  });
});
