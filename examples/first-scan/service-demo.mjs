// What it looks like to call LooksClear from your own app or API, where the URL comes from a user.
//
//   npm run service
//
// Keep allowPrivateTargets at its default (false) for any URL you didn't type yourself. The engine then
// refuses localhost, private networks and cloud metadata addresses, and checks every redirect too, so a
// user can't make your server scan its own network. None of the targets below is contacted.
import { BlockedTargetError, InvalidUrlError, ScanBlockedError, scanWebsite } from "@looksclear/engine";

/** The kind of function you'd put behind a "scan my site" form. */
async function scanForUser(url) {
  try {
    const result = await scanWebsite(url, { timeoutMs: 60_000 });
    return { ok: true, score: result.score, issues: result.issues.length };
  } catch (error) {
    if (error instanceof ScanBlockedError) return { ok: false, refused: `ScanBlockedError (${error.reason}): ${error.message}` };
    if (error instanceof BlockedTargetError) return { ok: false, refused: `BlockedTargetError: ${error.message}` };
    if (error instanceof InvalidUrlError) return { ok: false, refused: `InvalidUrlError: ${error.message}` };
    throw error;
  }
}

const attempts = [
  ["Your own dev server", "http://127.0.0.1:4319/"],
  ["localhost by name", "http://localhost:3000/admin"],
  ["Cloud metadata endpoint", "http://169.254.169.254/latest/meta-data/"],
  ["Private network", "http://10.0.0.5/"],
  ["IPv6 loopback", "http://[::1]/"],
  ["Not a web URL", "file:///etc/passwd"],
];

for (const [label, url] of attempts) {
  const outcome = await scanForUser(url);
  console.log(`${label.padEnd(24)} ${url}\n  -> ${outcome.ok ? `scanned: score ${outcome.score}` : `refused, ${outcome.refused}`}\n`);
}
