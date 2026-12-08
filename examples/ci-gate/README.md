# CI gate

Fail a CI job when a site you own drops below a score or has a high-severity finding. `gate.ts` shows the equivalent API integration.

In your own repository's workflow:

```yaml
- uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
  with:
    node-version: 22
- run: npm install --no-save @looksclear/engine@0.1.0   # or add it to devDependencies and run npm ci
- run: npx @looksclear/engine "$SCAN_URL" --fail-under "$MIN_SCORE" --fail-on high
  env:
    SCAN_URL: ${{ vars.STAGING_URL }}
    MIN_SCORE: "80"
```

Use the scoped `npx @looksclear/engine`: it runs the installed copy, whereas an unscoped `npx looksclear` outside a project with the package installed would look for a different package on npm.

Exit code `1` means a threshold failed. Thresholds count every finding, including `needs_review` ones, and the CLI doesn't yet print which threshold failed, so read the score and findings in the log. Exit code `3` means the scan was blocked or failed: for example, a staging site whose `robots.txt` disallows all crawlers blocks the scan.

Use a controlled staging URL. To scan a server started inside the CI job (for example on `127.0.0.1`), add `--allow-private`. It turns off the private-address protection for the whole scan, so never use it in a multi-tenant service or with URLs other people supply.

Inside this repository, `npm run build` and then `npm run gate --prefix examples/ci-gate` run the same check through `package.json`. The `gate` script uses POSIX shell syntax, as on Linux and macOS CI runners. The examples in this repository import from `../../src` so they typecheck against the current source; in your own project, import from `@looksclear/engine` instead.
