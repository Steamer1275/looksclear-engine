# Testing

From the package root run `npm install`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run examples:test`. Tests use loopback fixture servers from `test/helpers.ts` and do not intentionally access the public internet.

## Fetch-only comparison summary

The fetch-only comparison between the previous scanner version and the extracted engine covered 7 golden and 53 regression sites: 6/7 and 50/53 were identical to baseline. One site was newly detected as a bot-challenge page and blocked as intended. Three live-drift cases were each identical across both versions in 3/3 paired re-runs. No difference was attributable to an unintended code change. Per-site names, scores, and raw results are not included in this package.
