import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { isBotChallenge } from "../src/engine";

function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), "utf8");
}

describe("HTTP-200 bot challenge detection", () => {
  it.each(["challenge-incapsula-200.html", "challenge-incapsula-200-iframe.html"])("detects synthetic challenge fixture %s", (name) => {
    expect(isBotChallenge(200, {}, fixture(name))).toBe(true);
  });

  it("does not classify a synthetic shop homepage as a challenge", () => {
    expect(isBotChallenge(200, {}, fixture("large-real-homepage.html"))).toBe(false);
  });

  it("does not treat a challenge-platform script alone as a challenge", () => {
    const body = '<html><body>Welcome to our store<script src="/cdn-cgi/challenge-platform/h/g/scripts/invisible.js"></script></body></html>';
    expect(isBotChallenge(200, {}, body)).toBe(false);
  });

  it("does not classify a small legitimate page as a challenge", () => {
    expect(isBotChallenge(200, {}, "<html><body>Welcome to our store.</body></html>")).toBe(false);
  });

  it.each([
    "_Incapsula_Resource",
    "cf-chl-",
    "cf_chl_opt",
    "captcha-delivery.com",
    "px-captcha",
    "errors.edgesuite.net",
    "AkamaiGHost",
  ])("recognizes the strong vendor marker %s", (marker) => {
    expect(isBotChallenge(200, {}, `<script>${marker}</script><p>Access denied</p>`)).toBe(true);
  });

  it("requires fewer than 300 visible characters", () => {
    const body = `<p>${"x".repeat(300)}</p><script>_Incapsula_Resource</script>`;
    expect(isBotChallenge(200, {}, body)).toBe(false);
  });

  it("requires a body smaller than 16 KiB", () => {
    const body = `<script>_Incapsula_Resource${"x".repeat(16 * 1024)}</script>`;
    expect(isBotChallenge(200, {}, body)).toBe(false);
  });

  it("preserves existing non-200 challenge detection", () => {
    expect(isBotChallenge(403, {}, '<html><script src="/cdn-cgi/challenge-platform/x.js"></script></html>')).toBe(true);
  });
});

describe("script and style removal in HTTP-200 challenge detection", () => {
  // Over 300 characters, so the page only counts as a challenge if this script text is removed.
  const code = "var state = window.challengeState || {};".repeat(10);
  const page = (markup: string) => `<html><head><title>Checking</title></head><body>${markup}<p>Please wait</p></body></html>`;

  it.each([
    ["a plain closing tag", `<script>_Incapsula_Resource;${code}</script>`],
    ["upper-case tags", `<SCRIPT>_Incapsula_Resource;${code}</SCRIPT>`],
    ["mixed-case tags and attributes", `<Script type="text/javascript">_Incapsula_Resource;${code}</sCrIpT>`],
    ["a space before >", `<script>_Incapsula_Resource;${code}</script >`],
    ["a line break before >", `<script>_Incapsula_Resource;${code}</script\n>`],
    ["a tab and an attribute in the closing tag", `<script>_Incapsula_Resource;${code}</script\tdata-x="1">`],
    ["a slash in the closing tag", `<script>_Incapsula_Resource;${code}</script/>`],
    ["a slash after the start-tag name", `<script/src="/x.js">_Incapsula_Resource;${code}</script>`],
    ["several scripts", `<script>_Incapsula_Resource</script><p>Wait</p><script>${code}</script>`],
    ["a style block", `<style>${"body { color: black; }".repeat(20)}</style ><script>_Incapsula_Resource</script>`],
  ])("removes a script closed with %s", (_label, markup) => {
    expect(isBotChallenge(200, {}, page(markup))).toBe(true);
  });

  it("finds the real closing tag after text that only looks like one", () => {
    expect(isBotChallenge(200, {}, page(`<script>_Incapsula_Resource;${code}</script<${code}</script>`))).toBe(true);
  });

  it.each([
    ["an unterminated script", `<script>_Incapsula_Resource;${code}`],
    ["a closing tag with a longer name", `<script>_Incapsula_Resource;${code}</scripts>`],
    ["a closing tag broken by a vertical tab, which HTML does not treat as whitespace", `<script>_Incapsula_Resource;${code}</script\v>`],
    ["a custom element whose name starts with script", `<script-data>_Incapsula_Resource ${code}</script-data>`],
  ])("keeps the text of %s and so does not call the page a challenge", (_label, markup) => {
    expect(isBotChallenge(200, {}, page(markup))).toBe(false);
  });

  it.each([
    ["unclosed start tags", "<script "],
    ["start tags without a closing tag", "<script>"],
    ["broken closing tags", "</script "],
    ["unclosed style tags", "<style\t"],
    ["comment openers", "<!--"],
  ])("finishes quickly on a body of repeated %s just under 16 KiB", (_label, unit) => {
    const body = `_Incapsula_Resource${unit.repeat(Math.floor((16 * 1024 - 64) / unit.length))}`;
    expect(Buffer.byteLength(body, "utf8")).toBeLessThan(16 * 1024);
    const started = performance.now();
    isBotChallenge(200, {}, body);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
