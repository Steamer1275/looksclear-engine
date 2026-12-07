# Testing

From the package root run `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run examples:typecheck`, and `npm run test:package`. Tests use loopback fixture servers from `test/helpers.ts` and do not intentionally access the public internet. `npm run test:package` needs the npm registry or a warm npm cache, because it installs the packed tarball and its runtime dependencies into a scratch project.

`npm test` includes the security regression suite (`test/security.test.ts`: address classification, DNS rebinding, redirect revalidation, the verified-mode gate and the bot user agent) and the browser-proxy suite. The Chromium tests need `node node_modules/playwright/cli.js install chromium`; locally they are skipped if Chromium cannot launch, and in CI they fail instead.

`npm run test:package` checks the published file list, installs the tarball, imports the public API, runs a scan of a local page, compiles a NodeNext TypeScript consumer against the shipped declarations, and checks CLI exit codes.

## Fetch-only comparison summary (historical)

These figures come from the extraction of the engine from the hosted service's scanner, before this repository existed. They used private site lists and the previous scanner build, so they cannot be reproduced from this repository; they are kept for context.

The fetch-only comparison between the previous scanner version and the extracted engine covered 7 golden and 53 regression sites: 6/7 and 50/53 were identical to baseline. One site was newly detected as a bot-challenge page and blocked as intended. Three live-drift cases were each identical across both versions in 3/3 paired re-runs. No difference was attributable to an unintended code change. Per-site names, scores, and raw results are not included in this package.
