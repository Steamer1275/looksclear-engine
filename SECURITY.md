# Security policy

## Supported versions

The latest minor release in the `0.x` series is supported. Versions in the `0.1.x` line are supported while it is the latest `0.x` minor.

## Reporting

Report a vulnerability privately, either through [GitHub private vulnerability reporting](https://github.com/Steamer1275/looksclear-engine/security/advisories/new) (the repository's Security tab, then "Report a vulnerability") or by emailing security@looksclear.com. Please don't open a public issue for a vulnerability. Please include the affected version, environment, impact, and a minimal safe reproduction. Do not send live secrets, credentials, or customer data; redact or replace them with synthetic values.

Response and remediation timelines are best-effort goals. We use coordinated disclosure, normally allowing up to 90 days before public disclosure, and may disclose earlier once a fix ships.

## Safe harbour

Good-faith security research is welcome against installations you own only. Avoid disruption and stop if you encounter data that is not yours. This policy does not authorize testing third-party systems.

## Scope

In scope: the engine package, its CLI, its documented security boundaries, and vulnerabilities in supported dependencies that materially affect those components.

Out of scope: tests against third-party sites or services without their authorization, social engineering, physical attacks, denial-of-service testing, and findings that require access to a user's live secrets or customer data.

## Known limitations and deployment guidance

### Browser mode

When private targets are disabled, Chromium's HTTP, HTTPS, and WSS traffic is resolved and vetted by the guarded proxy, including redirects and subresources; Chromium's implicit loopback bypass is disabled. The route handler remains defense in depth. WebRTC's non-proxied UDP behavior is restricted by a Chromium flag only; non-HTTP schemes are not proxied, and a Chromium defect could bypass the proxy. Any multi-tenant browser deployment should enforce network-level egress controls that deny RFC1918, link-local, and metadata destinations.

### Plugins

Plugins run in-process with the host's full privileges, including network, filesystem, environment variables, and secrets. `ruleTimeoutMs` bounds asynchronous rule work, but a synchronous loop blocks the event loop, so neither the rule timeout nor the overall `timeoutMs` can fire. Never load untrusted plugins in-process. Isolate them in a `worker_threads` Worker with `resourceLimits` and terminate it on timeout, or use a child process or container.

### Private targets

`allowPrivateTargets` disables SSRF protection. Use it only for a trusted self-scan and never derive it from end-user input.

### TLS probe

The TLS probe connects to the already-vetted address with SNI and reports `socket.authorized`. It deliberately does not reject untrusted certificates, so it can report them; it does not send application data over that connection.

### Outbound requests

A scan requests public pages from the target, its `robots.txt`, sitemap-listed pages, linked policies, `security.txt`, and same-site assets. Browser mode also loads page subresources and can contact third-party hosts referenced by the target. Hostname and related DNS record checks use the system DNS resolver. Verified checks can send a benign redirect-test URL to the target and make read-only probes of target paths and backends.

Some checks contact other services:

- SEC-014 sends up to eight detected front-end library name/version pairs, labelled with the npm ecosystem, to `api.osv.dev`. There is currently no option to disable this lookup.
- Verified-mode subdomain checks send the target's registrable domain to `crt.sh` to search certificate-transparency records.
- If the target has no HSTS header and the bundled preload data cannot answer, the target hostname and registrable domain are queried at `hstspreload.org`.
- In verified mode, if target code exposes a Supabase project URL and public key, the scanner sends that public key to its project API to check API metadata, storage buckets, and up to 25 tables with a one-row limit. If target code exposes a Firebase database URL or project identifier, it makes a shallow read request to that database. Row and database contents are checked in memory and are not stored; findings name only the readable tables, listable storage buckets or readable database host.
- If a privacy policy is found, AI policy reading is explicitly enabled, and the operator has configured an Anthropic API key, the policy URL and text (up to 300,000 characters) are sent to Anthropic.

### AI mode

AI mode sends privacy-policy text to Anthropic using the operator's key. Policy text is untrusted and treated as data; the model output is schema-validated.

### Verified mode

`scanWebsite()` and the CLI never use verified mode. Through `runScan()`, verified mode adds active, read-only probes (listed under "Outbound requests" above and in the [API reference](docs/api.md#verified-mode)) and is refused unless the caller passes `ownershipVerified: true`. The engine does not check ownership itself. Set that flag only after your application has proved that the person requesting the scan controls the target, for example with a DNS TXT record or an HTML meta tag, and never from user input alone.

### Bot identity

Requests identify as `LooksClearBot/1.0` and honour `robots.txt` for the `looksclearbot` token. By default the user agent links to this file. If you run the engine as a service, set `LOOKSCLEAR_BOT_INFO_URL` to your own scanning-policy page so site owners can contact you rather than this project.
