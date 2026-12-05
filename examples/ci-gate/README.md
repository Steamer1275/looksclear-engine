# CI gate

Install the package in your CI project, set `SCAN_URL` to the site you own, and run `npm run gate --prefix examples/ci-gate`. It uses the CLI's score and high-severity exit gate. Set `MIN_SCORE` to change the floor. `gate.ts` also shows the equivalent API integration.

Example workflow:

```yaml
- run: npm ci
- run: npm run build
- run: npm run gate --prefix examples/ci-gate
  env:
    SCAN_URL: ${{ vars.STAGING_URL }}
    MIN_SCORE: "80"
```

Use a controlled staging URL. Do not use `--allow-private` in a multi-tenant service.
