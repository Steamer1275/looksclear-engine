# First scan: a flawed demo shop, scanned with `@looksclear/engine`

Run your first LooksClear scan in about five minutes, without pointing it at anyone's real website.

This example starts a small online tea shop on your own computer, scans it with the published npm package, and shows you what LooksClear reports. Then it scans a fixed copy of the same shop so you can see the score change.

- **The shop is fictional.** "Kettle & Leaf" is not a real business. Its pages, prices, company details and customer numbers are made up, and every email address uses the reserved `.example` domain.
- **It runs locally.** The server listens on `127.0.0.1` only, so nobody else on your network can reach it.
- **It is flawed on purpose.** The "before" version has deliberate mistakes: no privacy policy, pre-ticked checkout extras, an exposed example API key, missing security headers, unlabelled form fields, unsupported marketing claims and more.
- **Nothing here is a real key, product or customer.** The "key" is the example AWS documents for itself, `AKIAIOSFODNN7EXAMPLE`.

## What you will see

| | Score | Findings | Exit code with `--fail-under 80 --fail-on high` |
|---|---|---|---|
| `fixture/before`, the flawed shop | **39/100** | 1 critical, 8 high, 14 medium, 12 low | 1 (fails) |
| `fixture/after`, the same shop fixed | **98/100** | 0 critical, 0 high, 1 medium, 2 low | 0 (passes) |

These numbers were measured on 8 December 2026 and repeated on 9 December from a clean `npm ci`, using `@looksclear/engine` **0.1.0** (rule library `2026.12.04-r5`) on Node 24.14. `package-lock.json` pins 0.1.0, so you get the same version. A later engine release can move a score by a few points, which is why `npm test` checks score ranges and rule IDs rather than exact numbers.

![Top of the report for the flawed shop: score 39 out of 100](screenshots/report-before-top.png)

![Top of the report for the fixed shop: score 98 out of 100](screenshots/report-after-top.png)

The screenshots are real renders of the HTML report that `npm run scan` and `npm run scan:after` write. That page comes from this example's own script, [`lib/render-report.mjs`](lib/render-report.mjs). The engine itself returns data and plain text, not an HTML page.

## Findings are risks, not a verdict on the law

Read this before you trust a score.

- **A finding says something looks risky.** LooksClear reads the pages a visitor's browser would receive and flags patterns that often cause legal, security or accessibility trouble. It cites the law or guidance behind each rule so you know why the pattern matters. It does not decide that you broke that law.
- **A clean scan is not compliance.** 98/100 means this scanner found little it knows how to look for. It can't see your back end, your contracts, your staff training or what your policies really do, and it can't tell which laws apply to your business.
- **Confidence matters.** Each finding is labelled `proven` (observed directly, such as a missing header), `likely` (matched a clear pattern) or `needs_review` (a person should check it before acting). `needs_review` findings can be wrong, and the "after" scan below has a few.
- **The fixed shop is only fixed for the scanner.** "Kettle & Leaf" is made up. Giving it a privacy policy page doesn't make a real business compliant.

LooksClear is an automated risk assessment, not legal advice.

## Prerequisites

- **Node.js 22.19 or newer.** Check with `node --version`. npm comes with Node.
- **A terminal.** The commands are the same on Windows (PowerShell or Git Bash), macOS and Linux.
- **Internet access** for two things only: `npm ci` downloads the package from the npm registry, and one check looks up a library version on [OSV](https://osv.dev) (see [What this example connects to](#what-this-example-connects-to)).
- You do **not** need an account, an API key, a browser install or any other tool.

## Quick start

```sh
git clone https://github.com/Steamer1275/looksclear-engine.git
cd looksclear-engine/examples/first-scan
npm ci
npm run scan
npm run scan:after
```

This example has its own `package.json`. It installs the published `@looksclear/engine@0.1.0` from npm, so you don't need to install or build anything at the root of the repository. Use `npm ci` rather than `npm install`: it installs exactly what `package-lock.json` lists.

### 1. Scan the flawed shop

```sh
npm run scan
```

It starts the "before" shop on a free local port, scans it, prints the top findings, and writes `reports/before.json` and `reports/before.html`. Expected output (the port number differs on every run, and the middle of the list is cut here):

```text
Fixture "before" is running at http://127.0.0.1:40561/

    5%  Reading robots.txt
   10%  Loading the homepage
   ...
  100%  Done

Score: 39/100
Findings: 1 critical, 8 high, 14 medium, 12 low
Rules checked: 113, pages read: 4, took 3204 ms

#1 [critical] PRV-001  No privacy policy found  (likely)
     evidence: No privacy policy link found on 4 pages scanned.
     fix: Publish a privacy policy written for your product and link it in the footer of every page.
#2 [high] SEC-009  Secret key exposed in front-end code  (likely)
     evidence: AWS access key ID (fingerprint AKIA…1a5d44a2dc)
     fix: Revoke the key now, then move it to a server-side environment variable.
#3 [high] CON-004  No terms of service found  (likely)
     ...

...and 25 more in the report.

Wrote reports/before.json and reports/before.html
```

Open `reports/before.html` in a browser. Every finding has its evidence, the laws it relates to, and steps to fix it. The report never shows the example key itself, only a fingerprint.

![One finding in the report: SEC-009, a secret key exposed in front-end code](screenshots/finding-SEC-009.png)

### 2. Scan the fixed shop

```sh
npm run scan:after
```

Expected output, from the line `Score` on (progress lines left out):

```text
Score: 98/100
Findings: 0 critical, 0 high, 1 medium, 2 low
Rules checked: 115, pages read: 9, took 3530 ms

#1 [medium] CON-014  Subscription renewal and cancellation terms aren't clear  (needs_review)
     evidence: Automatic renewal isn't stated
     fix: State the renewal terms next to the subscribe button and offer one-click online cancellation.
#2 [low] PRV-005  Privacy policy is missing required information  (needs_review)
     evidence: Missing: International transfers and safeguards
     fix: Add a section for each missing item listed in the evidence.
#3 [low] CON-003  VAT mentioned but no VAT number shown  (needs_review)
     evidence: VAT is mentioned but no VAT registration number was found.
     fix: If you're VAT-registered, add your VAT number to the footer.

Wrote reports/after.json and reports/after.html
```

### 3. Compare the two

The two shops differ in these ways. Run `diff -r fixture/before fixture/after` (or compare the folders in your editor) to see every change.

| `before` | `after` |
|---|---|
| No privacy, terms, returns, delivery or accessibility pages | All five exist and are linked from the site |
| No company name, address or email | Footer has a company name, registered office and contact email (all fictional) |
| Pre-ticked gift wrap and "Delivery Protection Plus" at checkout, plus a date-of-birth field | Nothing is pre-ticked, and the date-of-birth field is gone |
| "+ service fee at checkout", fake countdown, "only 2 left", "clinically proven", "best in the world", "100% eco-friendly" | Plain prices and claims you could back up |
| Google Tag Manager, Google Analytics and the Meta Pixel with no consent tool | No third-party trackers |
| Unlabelled form fields, an image without `alt`, no `lang`, zoom disabled, focus outlines removed | Labels, `alt` text, `lang="en"`, zoom allowed, focus outlines kept |
| No security headers; `Server: nginx/1.18.0` and `X-Powered-By: Express 4.16.0`; a session cookie with no flags | CSP, HSTS, `nosniff`, frame and referrer policies; no version headers; a cookie with `HttpOnly`, `Secure` and `SameSite` |
| An example AWS key in `js/app.js`, a public source map, an old jQuery version banner | None of those, and a `/.well-known/security.txt` |

To look at either shop yourself, start it and open the address in a browser:

```sh
npm run fixture                       # the flawed shop at http://127.0.0.1:4319/
npm run fixture -- after --port 4320  # the fixed shop at http://127.0.0.1:4320/
```

Stop it with Ctrl+C. If the port is taken, the server stops and tells you so. It won't quietly use another one, because a scanner pointed at that port would then scan whatever else is listening there.

## All the commands

| Command | What it does | Expected result |
|---|---|---|
| `npm ci` | Installs the example's dependencies from the lockfile | `found 0 vulnerabilities`, about 6 seconds |
| `npm run scan` | Scans the flawed shop with the JavaScript API and writes `reports/before.{json,html}` | Score 39/100, exit code 0 |
| `npm run scan:after` | Scans the fixed shop and writes `reports/after.{json,html}` | Score 98/100, exit code 0 |
| `npm run cli` | Runs the real `looksclear` command against both shops with CI thresholds, then once without `--allow-private` | Three runs that end with `exit code 1: failed the thresholds`, `exit code 0: passed` and `exit code 3: scan blocked or failed` |
| `npm run service` | Shows how to call the engine safely when the URL comes from a user | Six refused targets, none contacted |
| `npm test` | Checks the example still behaves as described here | 6 tests pass, about 15 to 20 seconds |
| `npm run fixture` | Serves the flawed shop on `127.0.0.1:4319` (add `-- after` and `--port N`) | `Kettle & Leaf demo fixture (before) at http://127.0.0.1:4319/` |

`npm run scan` and `npm run scan:after` themselves exit 0 even when the score is low. They only report. The CLI thresholds are what turn a low score into a failing exit code.

## Reading a finding

Each finding has:

- **A rule ID**, such as `SEC-009`. The prefix is the area: `PRV` privacy, `CKE` cookies, `CON` consumer information, `MKT` marketing claims, `ACC` accessibility, `SEC` security, `HLT` health claims.
- **A severity**: `critical`, `high`, `medium` or `low`, from how serious the risk usually is.
- **A confidence label**: `proven`, `likely` or `needs_review`, as described above.
- **Evidence**: what was seen and where, for example the header that is missing or the text that matched.
- **Why it matters**: the laws or guidance behind the rule, in the HTML report.
- **A fix**: a summary and steps.

The score runs from 0 to 100. A critical finding the scanner is fairly sure of caps the score at 74, and a high one caps it at 89. `needs_review` findings weigh no more than a low one.

### What the "before" shop gets wrong, and what the scan said

| Deliberate problem | Where | Finding |
|---|---|---|
| No privacy policy anywhere | every page | PRV-001 No privacy policy found (critical) |
| AWS's documented example key in front-end JavaScript | `js/app.js` | SEC-009 Secret key exposed in front-end code (high) |
| Gift wrap and "Delivery Protection Plus" pre-ticked at checkout | `checkout.html` | CON-017 Pre-ticked extras (high) |
| No terms, no refund policy, no company name or address | site-wide | CON-004, CON-006, CON-001 (high) |
| "+ service fee at checkout" | home, checkout | CON-008 Possible drip pricing (high) |
| "Clinically proven to boost your immune system" | home | HLT-001 Health claims (high, needs review), MKT-004 Claims that need evidence |
| Email field with only a placeholder | home, contact, checkout | ACC-003 Form fields without labels (high, needs review) |
| `user-scalable=no` | every page | ACC-013 Zoom is disabled |
| Images with no `alt` | logo, about page | ACC-001 Images missing alt text |
| A file carrying an old jQuery 1.12.4 version banner | `js/jquery-1.12.4.min.js` | SEC-014 JavaScript library with known vulnerabilities |
| No security headers | server | SEC-004 No CSP, SEC-006 clickjacking, SEC-007 Referrer-Policy, SEC-008 Permissions-Policy (all proven) |
| `Server: nginx/1.18.0`, `X-Powered-By: Express 4.16.0` | server | SEC-015 Software version disclosed |
| Session cookie with no flags | server | SEC-020 Cookies without security flags |
| Public source map | `js/app.js.map` | SEC-011 Source maps are public |
| "No thanks, I don't like saving money" | home | CON-016 Confirmshaming |
| "Only 2 left in stock", a countdown that restarts | home | CON-011 Scarcity, CON-010 Urgency (needs review) |
| "Rated 4.9 by over 12,000 happy customers", "As seen on BBC…" | home | CON-012, CON-013 (needs review) |
| "100% eco-friendly", "carbon neutral" | home | MKT-005 Environmental claims without evidence |
| Forms with no privacy notice, and a date-of-birth field at checkout | contact, checkout | PRV-009, PRV-008 |
| Google Analytics and the Meta Pixel with no consent tool | `<head>` | CKE-005, PRV-007, and three checks listed as unconfirmed (below) |

The scan reports 35 findings in all. `reports/before.json` has every one with its evidence.

The jQuery file is **not jQuery**. It is an 8-line stand-in that carries the old version banner, so the vulnerable-library check has something harmless to find. The advisories it reports come from a real OSV lookup.

### What a scan without a browser won't claim

CKE-001 (tracking starts before consent), CKE-002 and CKE-008 appear under `summary.unconfirmed` in the JSON, not in the score. A scan without a browser sees the tracker tags in the page source but can't prove they fire before consent. That needs a real browser: set `browser: true` and install the optional `playwright` package. This example leaves the browser off on purpose, so it needs no browser download and loads none of the Google or Meta scripts the page references.

In `@looksclear/engine` 0.1.0, the CLI's text output doesn't list unconfirmed checks. They are in `--json` output and in the HTML report.

### Findings in the "after" scan to question

The fixed shop still has three findings, all `needs_review`:

- **CON-003 VAT number**: fair. The shop mentions VAT and shows no VAT number.
- **PRV-005 Privacy policy missing information**: half right. The policy has no section on international transfers. It does have a "Who we share it with" section, though, so the "recipients" part looks like a false positive.
- **CON-014 Subscription renewal terms**: looks like a false positive. The only subscription is a free monthly newsletter.

If you think a finding is wrong, the engine repository has a [false positive issue form](https://github.com/Steamer1275/looksclear-engine/issues/new?template=false_positive.yml). Give the rule ID, a minimal HTML snippet or public URL, and why it's wrong.

## Use it from the command line or in CI

```sh
npx @looksclear/engine http://127.0.0.1:4319/ --allow-private --fail-under 80 --fail-on high
```

Run `npm run fixture` in another terminal first, or let `npm run cli` do it for you. The exit codes are `0` passed, `1` a threshold failed, `2` usage error and `3` the scan was blocked or failed.

Use the scoped name, `npx @looksclear/engine`. It runs the copy in `node_modules` when there is one. The bare `npx looksclear` only works after a local install: outside one, npx would look for an unrelated, unregistered package called `looksclear`.

`--allow-private` lets the scan reach `127.0.0.1`. Use it only for a server you run yourself, and leave it off for URLs from anyone else. Without it the CLI refuses a local address and exits 3.

[`ci/looksclear.yml`](ci/looksclear.yml) is a GitHub Actions job that starts a site inside the runner, scans it, and fails the build on a low score or a high-severity finding. Copy it to `.github/workflows/looksclear.yml` in your own repository and change the three marked steps. It scans only the server it starts itself.

**Status of that workflow:** verified on GitHub Actions on 9 December 2026. GitHub only runs files under `.github/workflows/`, so this repository runs a copy of the job's steps in `.github/workflows/example-first-scan.yml`, and a check there fails if the two copies differ. In [that run](https://github.com/Steamer1275/looksclear-engine/actions/runs/48257328702) the job started the fixed site, scanned it and passed with a score of 98/100, and the example's commands and tests passed on Node 22 and 24. The failing path (exit 1 on the flawed site) is covered by `npm run cli` and `npm test`, which the same workflow runs.

## Use it from your own app

```js
import { scanWebsite, ScanBlockedError } from "@looksclear/engine";

const result = await scanWebsite("https://your-site.example");
console.log(result.score, result.issues.map((i) => `${i.ruleId} ${i.title}`));
```

If the URL comes from a user, leave `allowPrivateTargets` off, which is the default. The engine then refuses loopback, private networks and cloud-metadata addresses before sending anything, and checks every redirect. `npm run service` shows it, with real output:

```text
Your own dev server      http://127.0.0.1:4319/
  -> refused, ScanBlockedError (private): Local and private addresses can't be scanned.

Cloud metadata endpoint  http://169.254.169.254/latest/meta-data/
  -> refused, ScanBlockedError (private): Local and private addresses can't be scanned.

Private network          http://10.0.0.5/
  -> refused, ScanBlockedError (private): Local and private addresses can't be scanned.
```

It also refuses `localhost`, `[::1]` and `file:///etc/passwd`. The last gets the slightly odd message "Enter a full domain, like example.com".

## What this example connects to

- `npm ci` downloads the package and its dependencies, 26 packages in all, from the npm registry.
- The vulnerable-library check (SEC-014) sends a library name and version, here `jquery` and `1.12.4`, to the [OSV API](https://osv.dev) at `api.osv.dev`. Nothing about the shop is sent. The engine has no setting to turn this off yet.
- Everything else stays on `127.0.0.1`. The scan doesn't fetch the third-party scripts the page references, and **this example never scans anyone else's website.**

If `api.osv.dev` can't be reached, the scan still works, but SEC-014 is missing. The "before" score is then 40/100 (13 medium findings instead of 14), and the first test in `npm test` fails with `expected SEC-014 in the "before" scan`.

## Troubleshooting

| Problem | What to do |
|---|---|
| `npm ci` warns about the engine version, or a script fails with a syntax error | Check `node --version`. You need 22.19 or newer. |
| `Port 4319 is already in use` | Another program is using it. Run `npm run fixture -- --port 4320` and use that address. |
| The score isn't exactly 39 or 98 | You may have a different engine version. Run `npm ls @looksclear/engine`; it should say `0.1.0`. Use `npm ci`, not `npm install`. |
| `npm test` fails on SEC-014 | `api.osv.dev` is unreachable from your network. See the section above. |
| `npx looksclear` does something odd or finds no package | Use `npx @looksclear/engine` instead. |
| `reports/` is missing | Run `npm run scan` first. It creates the folder. |

## Files

```text
fixture/server.mjs        static server for both versions (127.0.0.1 only)
fixture/before/           the flawed shop
fixture/after/            the same shop, fixed
scan.mjs                  scan with the JavaScript API, print a summary, write JSON and HTML reports
lib/render-report.mjs     turns a scan result into one self-contained HTML page (escapes all site content)
cli-demo.mjs              the real CLI with CI thresholds, and its exit codes
service-demo.mjs          calling the engine safely with user-supplied URLs
ci/looksclear.yml         example GitHub Actions job
test.mjs                  six node:test checks for all of the above
screenshots/              real screenshots of the generated HTML report
reports/                  created when you scan (not committed)
```

This folder is an example in the engine repository. It isn't part of the published npm package and has no effect on it. Its only runtime dependency is `@looksclear/engine`.
