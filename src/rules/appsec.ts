import type { Rule } from "../types";
import { FINES, L } from "./sources";

/**
 * Application-security checks for fast-built ("vibecoded") apps.
 *
 * Passive checks run on every scan. Checks marked `verified` only run on sites
 * whose owner proved control (DNS TXT or meta tag) and are read-only. Anything
 * that needs an active attack (tampering with prices, reusing coupons, path
 * traversal, SSRF, auth bypass) is a `repo` check: it reads the owner's connected
 * code instead, and is never fired at a live site.
 */
const ALL = ["UK", "EU", "US"] as const;
const SEC = [L.ukGdprArt32, L.euGdprArt32, L.ftcSafeguards];

export const appsecRules: Rule[] = [
  {
    id: "SEC-022",
    category: "security",
    title: "Third-party scripts loaded without integrity checks",
    description:
      "Your pages load JavaScript from a public CDN without a Subresource Integrity (integrity=\"sha384-…\") attribute. If that CDN file is ever changed or the CDN is compromised, the new code runs on your site with full access to your visitors' data.",
    severity: "low",
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "passive", detector: "appsec.missing_sri" },
    laws: [L.mdnSri, L.owaspIntegrity, ...SEC],
    consequence: { summary: "Supply-chain attacks on CDN-hosted scripts have injected card skimmers and malware into thousands of sites at once." },
    fix: {
      summary: "Add integrity and crossorigin attributes to every CDN script, or self-host the file.",
      steps: ["Generate the hash (cdnjs and jsDelivr show it, or use srihash.org).", "Add integrity=\"sha384-…\" crossorigin=\"anonymous\" to the <script> tag.", "Pin an exact version in the URL so the hash stays valid."],
      code: { language: "html", snippet: '<script src="https://cdn.jsdelivr.net/npm/lib@1.2.3/dist/lib.min.js"\n  integrity="sha384-…" crossorigin="anonymous"></script>' },
    },
  },
  {
    id: "SEC-023",
    category: "security",
    title: "Script loaded from a known-compromised domain",
    description:
      "Your site loads a script from a domain that has been taken over and used to serve malware (for example polyfill.io, which in 2024 started redirecting visitors to scam and malware sites).",
    severity: "critical",
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "passive", detector: "appsec.compromised_cdn" },
    laws: [L.polyfillAttack, L.owaspIntegrity, ...SEC],
    consequence: { summary: "Every visitor may be served malicious code. Search engines and browsers can flag the whole site as unsafe.", fine: FINES.ukGdprStandard },
    fix: {
      summary: "Remove the script today, or replace it with a trusted copy (for polyfills, Cloudflare's or Fastly's mirror, or none at all for modern browsers).",
      steps: ["Delete the <script> tag that loads from the domain listed.", "If you still need polyfills, use cdnjs.cloudflare.com/polyfill or self-host.", "Check your analytics for unexpected redirects and tell users if you find any."],
    },
  },
  {
    id: "SEC-024",
    category: "security",
    title: "Weak or unsafe JSON Web Tokens",
    description:
      "We found a JWT that is unsigned (alg: none), signed with a well-known default secret, or a JWT signing secret written into front-end code. Anyone could then forge a valid-looking session and log in as any user.",
    severity: "critical",
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "passive", detector: "appsec.jwt" },
    laws: [L.owaspJwt, L.owaspAuth, ...SEC],
    consequence: { summary: "Forged tokens let attackers take over accounts, including admin accounts, without a password.", fine: FINES.ukGdprStandard },
    fix: {
      summary: "Rotate the signing secret to a long random value kept only on the server, and reject unsigned tokens.",
      steps: [
        "Generate a new secret of at least 32 random bytes and store it in a server-only environment variable.",
        "Remove any JWT secret from front-end code and rebuild.",
        "Make your server verify the signature and reject alg: none.",
        "Invalidate existing sessions after rotating.",
      ],
      code: { language: "bash", snippet: 'node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"' },
    },
  },
  {
    id: "SEC-025",
    category: "security",
    title: "Subdomain may be open to takeover",
    description:
      "A subdomain your site links to points (via DNS CNAME) at a hosting service where the project no longer exists. Anyone could claim that project and serve their own content on your subdomain: phishing pages, malware, or cookie theft.",
    severity: "high",
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "dns", detector: "appsec.subdomain_takeover" },
    laws: [L.mdnTakeover, L.canITakeOver, ...SEC],
    consequence: { summary: "A taken-over subdomain is trusted by browsers as part of your site and can be used to phish your customers or steal cookies set for your domain." },
    fix: {
      summary: "Delete the dangling DNS record, or reclaim the project on the hosting service.",
      steps: ["Remove the CNAME record for the subdomain listed if you no longer use it.", "If you do use it, recreate the project on the service so the name is yours again.", "Review all DNS records when you shut down a project."],
    },
  },
  {
    id: "SEC-026",
    category: "security",
    title: "Prices or totals sent from the browser",
    description:
      "A form on your site sends a price, amount or total from the browser. If your server or payment provider trusts that value, a customer can edit it and pay whatever they like.",
    severity: "medium",
    jurisdictions: [...ALL],
    packs: ["ecommerce"],
    detection: { method: "passive", detector: "appsec.client_price" },
    laws: [L.owaspBusinessLogic, L.owaspInsecureDesign],
    consequence: { summary: "Price tampering causes direct financial loss and is one of the first things attackers try on a new shop." },
    fix: {
      summary: "Look up prices on the server from the product or plan ID, and ignore any price sent by the browser.",
      steps: ["Send only product IDs and quantities from the browser.", "On the server, look up the price and build the checkout session from that.", "With Stripe, use Price IDs rather than price_data built from client input."],
      code: { language: "ts", snippet: "// server: never trust req.body.price\nconst product = await db.product.findUnique({ where: { id: body.productId } });\nawait stripe.checkout.sessions.create({ line_items: [{ price: product.stripePriceId, quantity }] , mode: \"payment\", ... });" },
    },
  },
  {
    id: "SEC-027",
    category: "security",
    title: "Redirect parameter accepts full URLs (possible open redirect)",
    description:
      "A link on your site passes a full web address in a parameter such as ?next= or ?redirect=. If your app redirects to whatever is in that parameter, attackers can send people a genuine-looking link to your site that lands them on a phishing page, and can steal password-reset or OAuth tokens.",
    severity: "low",
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "passive", detector: "appsec.open_redirect" },
    laws: [L.owaspRedirects, L.owaspAccess],
    consequence: { summary: "Open redirects are widely used in phishing because the link starts with your real domain." },
    fix: {
      summary: "Only redirect to relative paths or an allow-list of your own domains.",
      steps: ["Accept only values that start with a single / (not //).", "Or map short names to fixed URLs on the server.", "Reject anything else and fall back to the homepage."],
      code: { language: "ts", snippet: 'const next = url.searchParams.get("next") ?? "/";\nconst safe = next.startsWith("/") && !next.startsWith("//") ? next : "/";' },
    },
  },
  {
    id: "SEC-028",
    category: "security",
    title: "Phone verification form with no bot protection (SMS pumping risk)",
    description:
      "A form sends text messages (verification codes or links) and we couldn't see any bot protection. Fraudsters automate these forms to send thousands of texts to premium numbers they profit from, and you pay the SMS bill.",
    severity: "medium",
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "passive", detector: "appsec.sms_pumping" },
    laws: [L.smsPumping, L.owaspBusinessLogic],
    consequence: { summary: "SMS pumping can run up thousands in carrier charges overnight." },
    fix: {
      summary: "Add rate limits, a CAPTCHA or Turnstile, and block expensive destination countries you don't serve.",
      steps: ["Limit codes per phone number, per IP and per hour on the server.", "Add Cloudflare Turnstile or similar before sending.", "Turn on your SMS provider's fraud guard and geo-permissions."],
    },
  },
  {
    id: "SEC-029",
    category: "security",
    title: "Database or storage readable with your public key",
    description:
      "Using only the public key that your site ships to every visitor, we could read rows from database tables or list storage buckets. Without row-level security or locked-down rules, anyone can download that data.",
    severity: "critical",
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "verified", detector: "appsec.backend_exposure" },
    laws: [L.supabaseRls, L.firebaseRules, ...SEC],
    consequence: { summary: "This is the most common cause of data leaks in AI-built apps. If personal data is exposed, it's likely a reportable breach.", fine: FINES.ukGdpr },
    fix: {
      summary: "Turn on row-level security (Supabase) or lock down security rules (Firebase) for every table, collection and bucket.",
      steps: ["Enable RLS on every table listed and add owner-only policies.", "Make storage buckets private and serve files with signed URLs.", "For Firebase, replace any 'if true' rules with request.auth checks.", "Check access logs to see whether the data was read by others."],
      code: { language: "sql", snippet: "alter table public.profiles enable row level security;\ncreate policy \"read own profile\" on public.profiles\n  for select using (auth.uid() = id);" },
    },
  },
  {
    id: "SEC-040",
    category: "security",
    title: "Source code or config folder publicly downloadable",
    description: "On your verified site, a common sensitive path (such as /.git/ or /.env) is publicly served. A downloadable .git folder lets anyone rebuild your source code, including any secrets in its history.",
    severity: "critical",
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "verified", detector: "appsec.verified_exposures" },
    laws: [L.owaspMisconfig, ...SEC],
    consequence: { summary: "Exposed .git folders and .env files regularly lead to full compromise of the app and its database.", fine: FINES.ukGdprStandard },
    fix: { summary: "Block dotfiles at your web server or CDN, remove the files from the deployed site and rotate every secret they contain.", steps: ["Deploy only build output, not the project folder.", "Add a rule denying requests to /.git, /.env and other dotfiles.", "Rotate any credentials that were exposed."] },
  },

  // ---- Repo-only checks (need the connected GitHub repo; never tested against a live site) ----
  repoRule("SEC-035", "Login can be skipped by sending a header", "Middleware or API code trusts a header the client can set (for example x-user-id, x-forwarded-for or x-middleware-subrequest) to decide who is logged in or whether to run auth.", "critical", [L.owaspAuth, L.nextMiddlewareCve], "Never decide identity from request headers. Verify the session or token on the server for every protected route, and upgrade Next.js to a patched version."),
  repoRule("SEC-036", "Checkout trusts prices from the browser", "Checkout code builds the charge from a price or amount sent by the client instead of looking it up on the server.", "high", [L.owaspBusinessLogic], "Look up prices server-side from product IDs and use payment-provider Price IDs."),
  repoRule("SEC-037", "Discount codes can be reused or stacked", "Coupon logic doesn't record redemptions or enforce one-per-customer limits, so a code can be used again and again.", "medium", [L.owaspBusinessLogic], "Record each redemption in the database inside the same transaction as the order, and enforce limits there."),
  repoRule("SEC-038", "SMS or email sending endpoint without rate limits", "An endpoint that sends SMS, WhatsApp or email has no per-number, per-IP or global rate limit.", "high", [L.smsPumping, L.owaspBusinessLogic], "Add rate limits and bot protection, and cap daily spend with your provider."),
  repoRule("SEC-039", "File download or upload path built from user input", "File paths are joined with user-supplied names without normalising them, allowing ../ to reach files outside the intended folder (path traversal).", "high", [L.owaspPathTraversal], "Resolve the final path and check it is inside the allowed folder, or look files up by ID."),
  repoRule("SEC-042", "Server fetches URLs supplied by users (SSRF)", "A feature such as link previews, image import or webhooks fetches any URL the user gives it, which can be used to reach cloud metadata endpoints and steal cloud credentials.", "high", [L.owaspSsrf], "Allow-list destinations, block private and link-local IP ranges after DNS resolution, and disable redirects."),
  repoRule("SEC-043", "Password-reset links built from the Host header", "Reset emails build their link from the incoming request's Host header, so an attacker can make the victim's reset link point at the attacker's domain and capture the token.", "high", [L.owaspForgotPassword], "Build links from a fixed configured site URL, never from request headers."),
  repoRule("SEC-044", "Login or reset reveals whether an account exists", "Error messages differ for unknown emails, letting attackers confirm which emails have accounts before targeting them.", "low", [L.owaspAuthCheat], "Return the same message and timing whether or not the account exists."),
  repoRule("SEC-045", "JWTs not verified properly on the server", "Tokens are decoded without verifying the signature, or the code accepts alg: none or lets the token choose its own algorithm.", "critical", [L.owaspJwt], "Always verify with a fixed algorithm and server-side secret or public key."),
  repoRule("SEC-046", "Database admin key used in browser code", "A Supabase service-role key, Firebase admin credential or database URL with a password is imported into client-side code.", "critical", [L.supabaseRls, L.owaspAccess], "Keep admin credentials in server-only code and environment variables without a public prefix."),
];

function repoRule(id: string, title: string, description: string, severity: Rule["severity"], laws: Rule["laws"], fix: string): Rule {
  return {
    id,
    category: "security",
    title,
    description,
    severity,
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "repo", detector: `repo.${id.toLowerCase()}` },
    laws: [...laws, ...SEC],
    consequence: { summary: "Checked in your connected repository's code. These problems can't be confirmed safely by scanning a live site." },
    fix: { summary: fix, steps: [fix] },
  };
}
