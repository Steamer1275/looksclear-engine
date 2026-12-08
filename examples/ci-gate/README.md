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

The `gate` script uses POSIX shell syntax, as on Linux and macOS CI runners, and expects `@looksclear/engine` to be installed in the project that runs it (so the `looksclear` command is available). The examples in this repository import from `../../src` so they typecheck against the current source; in your own project, import from `@looksclear/engine` instead.
