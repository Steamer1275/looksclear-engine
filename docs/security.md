# Security model

The engine scans untrusted URLs and treats targets and responses as hostile. By default it is passive: it does not submit forms or send user credentials.

- The network layer validates HTTP(S) targets and rejects URL credentials.
- IPv4/IPv6 private, loopback, link-local, metadata (including the Azure platform address `168.63.129.16`), multicast, translation (NAT64, including local-use `64:ff9b:1::/48`), benchmarking, and documentation ranges are blocked; undici's lookup rechecks every resolved address at connection time and refuses the connection if any answer is private.
- Redirects are manual, every hop is validated, and the limit is five.
- Requests use GET/HEAD, a 12,000 ms per-request timeout, 3,000,000-byte body cap, and 70 passive / 120 verified request budget.
- Host spacing is at least 350 ms; `Crawl-delay` is honored up to 5 seconds. Robots token: `looksclearbot`.
- `scanWebsite` defaults to a 120,000 ms wall-clock cap; custom rules default to 10,000 ms.
- The TLS probe connects to the vetted address with SNI and reports `socket.authorized`; it deliberately does not reject untrusted certificates, so it can report them.
- Browser mode sends Chromium HTTP(S) and WSS through an in-process guarded proxy. The proxy resolves and vets each destination and connects to the vetted address, covering redirects and subresources; Chromium's loopback bypass is disabled. Refused browser destinations are listed in scan notes.

The browser proxy does not cover non-HTTP schemes. WebRTC is restricted only by a Chromium flag, and a Chromium defect could bypass proxying. Multi-tenant deployments should also apply network-level egress controls denying RFC1918, link-local, and metadata addresses.

`allowPrivateTargets` disables SSRF protection and must never be derived from end-user input. Verified mode is available only through `runScan` and is refused unless the caller passes `ownershipVerified: true`; set it only after your own ownership check. This is not an intrusive penetration tester: it does not brute-force paths, exploit vulnerabilities, or test accounts.

Requests identify as `LooksClearBot/1.0`. Operators running the engine as a service should set `LOOKSCLEAR_BOT_INFO_URL` to their own scanning-policy page.

Plugins run in-process with the host's network, filesystem, environment, and secrets. Custom-rule timeouts stop asynchronous evaluations, not synchronous infinite loops. Never load untrusted plugins in-process; isolate them in a worker thread with resource limits or a child process/container that can be terminated.

AI mode sends privacy-policy text to Anthropic using the operator's key. The text is untrusted and treated as data, and the output is schema-validated. See the [security policy](../SECURITY.md) for reporting and supported-version information.
