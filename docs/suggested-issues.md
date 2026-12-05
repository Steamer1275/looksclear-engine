# Suggested issues

Proposals based on identified gaps; not commitments.

1. **Pin browser DNS resolution** — Chromium resolves independently of the guarded HTTP client. Labels: `security`, `good first issue`.
2. **Add SARIF output** — Map rule IDs, severity, and evidence to SARIF 2.1.0. Labels: `enhancement`.
3. **Expand offline rule coverage** — Add positive and compliant-negative fixtures for passive rules. Labels: `tests`.
4. **Separate OSV matching from networking** — Test advisory matching using canned data. Labels: `tests`, `security`.
5. **Define false-positive evidence format** — Include URL, rule ID, evidence, and scanner version. Labels: `documentation`.
6. **Create rule proposal review** — Require jurisdiction, legal source, detection idea, and false-positive analysis. Labels: `process`.
7. **Measure regression request counts** — Preserve per-site duration and attempt metrics. Labels: `tests`.
8. **Add GitHub Action wrapper** — Reuse CLI thresholds and artifacts. Labels: `enhancement`.
9. **Expand malformed-markup fixtures** — Preserve links in invalid HTML. Labels: `tests`.
10. **Review offline DNS coverage** — Test parsers separately from live checks. Labels: `tests`.
11. **Exercise response limits** — Cover slow-drip, redirects, and body caps locally. Labels: `security`, `tests`.
12. **Document mode reproducibility** — Explain optional dependencies and fetch/browser/AI differences. Labels: `documentation`.
