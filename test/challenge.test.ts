import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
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
