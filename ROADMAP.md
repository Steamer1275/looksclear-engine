# Roadmap

No dates are promised.

## 1. Foundation
- [x] Standalone package structure and API
- [x] Passive CLI and plugin interface
- [x] Initial SSRF protections and local tests
- [x] Packed-tarball install test and strict lint in CI
- [x] Public npm release (0.1.0, 8 December 2026)

## 2. Engineering
- [ ] Expand rule-level positive/negative coverage
- [ ] Built-in detector for IP-005, or remove the definition
- [ ] Script to refresh the bundled Chromium HSTS preload data
- [ ] Tests that exercise the optional axe-core integration
- [ ] Pin browser-mode DNS resolution
- [ ] Add SARIF output
- [ ] Add a GitHub Action wrapper
- [ ] Add more offline fixtures

## 3. Release
- [ ] Publish with npm provenance (0.1.0 was published by hand, without it)
- [x] Tag the first release (v0.1.0)
- [ ] Option to disable or replace the OSV lookup for offline/air-gapped use.

## 4. Community
- [ ] Curate good-first-issues
- [ ] Establish a rule-proposal process

## 5. Sustainability
- [ ] Define a sustainable maintenance and review model
