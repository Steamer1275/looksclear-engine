import type { VendorCategory } from "./types";

/**
 * Third-party vendor fingerprints. Matched against script/iframe/link URLs, network
 * requests (browser mode) and inline script text.
 * `essential` vendors don't need cookie consent (payments, security, consent tools).
 */
export interface VendorDef {
  id: string;
  name: string;
  category: VendorCategory;
  /** Hostname suffixes (matched against request/script hosts). */
  hosts?: string[];
  /** Regexes matched against inline script text or HTML. */
  inline?: RegExp[];
  /** Names a privacy policy might use for this vendor. */
  policyAliases: string[];
  essential?: boolean;
  /** Chat vendors that offer AI replies. */
  aiCapable?: boolean;
  /** Tracker that typically needs consent in UK/EU. */
  needsConsent: boolean;
}

export const VENDORS: VendorDef[] = [
  // Analytics
  { id: "ga4", name: "Google Analytics", category: "analytics", hosts: ["google-analytics.com", "analytics.google.com"], inline: [/gtag\(\s*['"]config['"]\s*,\s*['"]G-/, /\bG-[A-Z0-9]{8,12}\b.*gtag/s], policyAliases: ["google analytics", "google"], needsConsent: true },
  { id: "gtm", name: "Google Tag Manager", category: "tag_manager", hosts: ["googletagmanager.com"], inline: [/GTM-[A-Z0-9]{5,8}/], policyAliases: ["google tag manager", "google"], needsConsent: true },
  { id: "plausible", name: "Plausible Analytics", category: "analytics", hosts: ["plausible.io"], policyAliases: ["plausible"], needsConsent: false },
  { id: "fathom", name: "Fathom Analytics", category: "analytics", hosts: ["usefathom.com", "cdn.usefathom.com"], policyAliases: ["fathom"], needsConsent: false },
  { id: "simpleanalytics", name: "Simple Analytics", category: "analytics", hosts: ["simpleanalyticscdn.com", "scripts.simpleanalyticscdn.com"], policyAliases: ["simple analytics"], needsConsent: false },
  { id: "vercel-analytics", name: "Vercel Web Analytics", category: "analytics", hosts: ["va.vercel-scripts.com"], inline: [/\/_vercel\/insights\/script\.js/], policyAliases: ["vercel"], needsConsent: false },
  { id: "umami", name: "Umami", category: "analytics", hosts: ["umami.is", "cloud.umami.is"], policyAliases: ["umami"], needsConsent: false },
  { id: "mixpanel", name: "Mixpanel", category: "analytics", hosts: ["mixpanel.com", "mxpnl.com"], policyAliases: ["mixpanel"], needsConsent: true },
  { id: "amplitude", name: "Amplitude", category: "analytics", hosts: ["amplitude.com", "cdn.amplitude.com"], policyAliases: ["amplitude"], needsConsent: true },
  { id: "segment", name: "Segment", category: "analytics", hosts: ["segment.com", "segment.io", "cdn.segment.com"], policyAliases: ["segment", "twilio segment"], needsConsent: true },
  { id: "posthog", name: "PostHog", category: "analytics", hosts: ["posthog.com", "i.posthog.com", "us.i.posthog.com", "eu.i.posthog.com"], inline: [/posthog\.init\(/], policyAliases: ["posthog"], needsConsent: true },
  { id: "heap", name: "Heap", category: "analytics", hosts: ["heap.io", "heapanalytics.com"], policyAliases: ["heap"], needsConsent: true },
  { id: "matomo", name: "Matomo", category: "analytics", hosts: ["matomo.cloud"], inline: [/_paq\.push\(/], policyAliases: ["matomo", "piwik"], needsConsent: true },
  { id: "yandex", name: "Yandex Metrica", category: "analytics", hosts: ["mc.yandex.ru", "mc.yandex.com"], policyAliases: ["yandex"], needsConsent: true },
  { id: "cloudflare-insights", name: "Cloudflare Web Analytics", category: "analytics", hosts: ["static.cloudflareinsights.com"], policyAliases: ["cloudflare"], needsConsent: false },

  // Session replay
  { id: "hotjar", name: "Hotjar", category: "session_replay", hosts: ["hotjar.com", "hotjar.io"], inline: [/hjid\s*:/], policyAliases: ["hotjar"], needsConsent: true },
  { id: "clarity", name: "Microsoft Clarity", category: "session_replay", hosts: ["clarity.ms"], inline: [/clarity\.ms\/tag/], policyAliases: ["clarity", "microsoft"], needsConsent: true },
  { id: "fullstory", name: "FullStory", category: "session_replay", hosts: ["fullstory.com"], inline: [/_fs_org/], policyAliases: ["fullstory"], needsConsent: true },
  { id: "logrocket", name: "LogRocket", category: "session_replay", hosts: ["logrocket.io", "lr-ingest.io", "logrocket.com", "lr-in-prod.com"], policyAliases: ["logrocket"], needsConsent: true },
  { id: "mouseflow", name: "Mouseflow", category: "session_replay", hosts: ["mouseflow.com"], policyAliases: ["mouseflow"], needsConsent: true },
  { id: "smartlook", name: "Smartlook", category: "session_replay", hosts: ["smartlook.com", "smartlook.cloud"], policyAliases: ["smartlook"], needsConsent: true },
  { id: "luckyorange", name: "Lucky Orange", category: "session_replay", hosts: ["luckyorange.com", "luckyorange.net"], policyAliases: ["lucky orange"], needsConsent: true },

  // Advertising
  { id: "meta-pixel", name: "Meta Pixel", category: "advertising", hosts: ["connect.facebook.net", "facebook.com/tr"], inline: [/fbq\(\s*['"]init['"]/], policyAliases: ["meta", "facebook"], needsConsent: true },
  { id: "tiktok-pixel", name: "TikTok Pixel", category: "advertising", hosts: ["analytics.tiktok.com"], inline: [/ttq\.load\(/], policyAliases: ["tiktok"], needsConsent: true },
  { id: "google-ads", name: "Google Ads", category: "advertising", hosts: ["googleadservices.com", "googlesyndication.com", "doubleclick.net", "adservice.google.com"], inline: [/\bAW-\d{6,}/], policyAliases: ["google ads", "google adsense", "doubleclick", "google"], needsConsent: true },
  { id: "linkedin-insight", name: "LinkedIn Insight Tag", category: "advertising", hosts: ["snap.licdn.com", "px.ads.linkedin.com"], inline: [/_linkedin_partner_id/], policyAliases: ["linkedin"], needsConsent: true },
  { id: "x-pixel", name: "X (Twitter) Pixel", category: "advertising", hosts: ["static.ads-twitter.com", "analytics.twitter.com", "ads-api.twitter.com"], inline: [/twq\(\s*['"]config/], policyAliases: ["twitter", " x "], needsConsent: true },
  { id: "pinterest-tag", name: "Pinterest Tag", category: "advertising", hosts: ["ct.pinterest.com", "s.pinimg.com/ct"], inline: [/pintrk\(\s*['"]load/], policyAliases: ["pinterest"], needsConsent: true },
  { id: "snap-pixel", name: "Snap Pixel", category: "advertising", hosts: ["sc-static.net", "tr.snapchat.com"], policyAliases: ["snap", "snapchat"], needsConsent: true },
  { id: "reddit-pixel", name: "Reddit Pixel", category: "advertising", hosts: ["redditstatic.com/ads", "alb.reddit.com"], inline: [/rdt\(\s*['"]init/], policyAliases: ["reddit"], needsConsent: true },
  { id: "bing-uet", name: "Microsoft Advertising (UET)", category: "advertising", hosts: ["bat.bing.com"], policyAliases: ["microsoft advertising", "bing", "microsoft"], needsConsent: true },
  { id: "criteo", name: "Criteo", category: "advertising", hosts: ["criteo.com", "criteo.net"], policyAliases: ["criteo"], needsConsent: true },
  { id: "taboola", name: "Taboola", category: "advertising", hosts: ["taboola.com"], policyAliases: ["taboola"], needsConsent: true },
  { id: "outbrain", name: "Outbrain", category: "advertising", hosts: ["outbrain.com"], policyAliases: ["outbrain"], needsConsent: true },

  // Fingerprinting
  { id: "fingerprintjs", name: "Fingerprint (FingerprintJS)", category: "fingerprinting", hosts: ["fpjs.io", "fpcdn.io", "api.fpjs.io", "openfpcdn.io"], inline: [/FingerprintJS\.load\(/], policyAliases: ["fingerprint"], needsConsent: true },

  // Chat / support
  { id: "intercom", name: "Intercom", category: "chat", hosts: ["intercom.io", "intercomcdn.com", "widget.intercom.io"], policyAliases: ["intercom"], aiCapable: true, needsConsent: false },
  { id: "drift", name: "Drift", category: "chat", hosts: ["drift.com", "driftt.com"], policyAliases: ["drift", "salesloft"], aiCapable: true, needsConsent: true },
  { id: "crisp", name: "Crisp", category: "chat", hosts: ["crisp.chat", "client.crisp.chat"], policyAliases: ["crisp"], aiCapable: true, needsConsent: false },
  { id: "tidio", name: "Tidio", category: "chat", hosts: ["tidio.co", "tidiochat.com"], policyAliases: ["tidio"], aiCapable: true, needsConsent: false },
  { id: "zendesk", name: "Zendesk", category: "chat", hosts: ["zdassets.com", "zendesk.com", "zopim.com"], policyAliases: ["zendesk"], aiCapable: true, needsConsent: false },
  { id: "livechat", name: "LiveChat", category: "chat", hosts: ["livechatinc.com"], policyAliases: ["livechat"], aiCapable: true, needsConsent: false },
  { id: "tawk", name: "tawk.to", category: "chat", hosts: ["tawk.to", "embed.tawk.to"], policyAliases: ["tawk"], aiCapable: true, needsConsent: false },
  { id: "hubspot-chat", name: "HubSpot", category: "crm", hosts: ["hs-scripts.com", "hubspot.com", "hs-analytics.net", "hsforms.net", "hscollectedforms.net", "usemessages.com"], policyAliases: ["hubspot"], aiCapable: true, needsConsent: true },
  { id: "chatbase", name: "Chatbase", category: "ai", hosts: ["chatbase.co"], policyAliases: ["chatbase"], aiCapable: true, needsConsent: false },
  { id: "voiceflow", name: "Voiceflow", category: "ai", hosts: ["voiceflow.com"], policyAliases: ["voiceflow"], aiCapable: true, needsConsent: false },
  { id: "botpress", name: "Botpress", category: "ai", hosts: ["botpress.cloud", "bpcontent.cloud"], policyAliases: ["botpress"], aiCapable: true, needsConsent: false },
  { id: "elevenlabs-convai", name: "ElevenLabs", category: "ai", hosts: ["elevenlabs.io"], policyAliases: ["elevenlabs"], aiCapable: true, needsConsent: false },

  // AI APIs (called from the browser)
  { id: "openai", name: "OpenAI", category: "ai", hosts: ["api.openai.com", "oaiusercontent.com"], inline: [/api\.openai\.com/], policyAliases: ["openai", "chatgpt", "gpt"], aiCapable: true, needsConsent: false },
  { id: "anthropic", name: "Anthropic (Claude)", category: "ai", hosts: ["api.anthropic.com"], inline: [/api\.anthropic\.com/], policyAliases: ["anthropic", "claude"], aiCapable: true, needsConsent: false },
  { id: "google-ai", name: "Google Gemini API", category: "ai", hosts: ["generativelanguage.googleapis.com"], inline: [/generativelanguage\.googleapis\.com/], policyAliases: ["gemini", "google ai", "google"], aiCapable: true, needsConsent: false },
  { id: "mistral", name: "Mistral AI", category: "ai", hosts: ["api.mistral.ai"], policyAliases: ["mistral"], aiCapable: true, needsConsent: false },
  { id: "groq", name: "Groq", category: "ai", hosts: ["api.groq.com"], policyAliases: ["groq"], aiCapable: true, needsConsent: false },
  { id: "replicate", name: "Replicate", category: "ai", hosts: ["api.replicate.com", "replicate.delivery"], policyAliases: ["replicate"], aiCapable: true, needsConsent: false },
  { id: "openrouter", name: "OpenRouter", category: "ai", hosts: ["openrouter.ai"], policyAliases: ["openrouter"], aiCapable: true, needsConsent: false },

  // Payments
  { id: "stripe", name: "Stripe", category: "payments", hosts: ["js.stripe.com", "checkout.stripe.com", "m.stripe.network", "buy.stripe.com"], policyAliases: ["stripe"], essential: true, needsConsent: false },
  { id: "paypal", name: "PayPal", category: "payments", hosts: ["paypal.com", "paypalobjects.com"], policyAliases: ["paypal"], essential: true, needsConsent: false },
  { id: "lemonsqueezy", name: "Lemon Squeezy", category: "payments", hosts: ["lemonsqueezy.com", "lmsqueezy.com"], policyAliases: ["lemon squeezy"], essential: true, needsConsent: false },
  { id: "paddle", name: "Paddle", category: "payments", hosts: ["paddle.com", "cdn.paddle.com"], policyAliases: ["paddle"], essential: true, needsConsent: false },
  { id: "square", name: "Square", category: "payments", hosts: ["squareup.com", "squarecdn.com"], policyAliases: ["square"], essential: true, needsConsent: false },
  { id: "braintree", name: "Braintree", category: "payments", hosts: ["braintreegateway.com", "braintree-api.com"], policyAliases: ["braintree", "paypal"], essential: true, needsConsent: false },
  { id: "adyen", name: "Adyen", category: "payments", hosts: ["adyen.com"], policyAliases: ["adyen"], essential: true, needsConsent: false },
  { id: "gumroad", name: "Gumroad", category: "payments", hosts: ["gumroad.com"], policyAliases: ["gumroad"], essential: true, needsConsent: false },

  // BNPL
  { id: "klarna", name: "Klarna", category: "bnpl", hosts: ["klarna.com", "klarnaservices.com", "klarnacdn.net"], policyAliases: ["klarna"], essential: true, needsConsent: false },
  { id: "clearpay", name: "Clearpay / Afterpay", category: "bnpl", hosts: ["afterpay.com", "clearpay.co.uk", "static-us.afterpay.com", "portal.afterpay.com"], policyAliases: ["clearpay", "afterpay"], essential: true, needsConsent: false },
  { id: "affirm", name: "Affirm", category: "bnpl", hosts: ["affirm.com"], policyAliases: ["affirm"], essential: true, needsConsent: false },

  // E-commerce platforms
  { id: "shopify", name: "Shopify", category: "ecommerce", hosts: ["cdn.shopify.com", "myshopify.com", "shopifycdn.com"], inline: [/Shopify\.shop\s*=/], policyAliases: ["shopify"], essential: true, needsConsent: false },
  { id: "woocommerce", name: "WooCommerce", category: "ecommerce", inline: [/wp-content\/plugins\/woocommerce|class="[^"]*\bwoocommerce\b/i], policyAliases: ["woocommerce"], essential: true, needsConsent: false },
  { id: "bigcommerce", name: "BigCommerce", category: "ecommerce", hosts: ["bigcommerce.com"], policyAliases: ["bigcommerce"], essential: true, needsConsent: false },

  // CRM / email
  { id: "mailchimp", name: "Mailchimp", category: "email", hosts: ["list-manage.com", "chimpstatic.com", "mailchimp.com"], policyAliases: ["mailchimp", "intuit"], needsConsent: false },
  { id: "klaviyo", name: "Klaviyo", category: "email", hosts: ["klaviyo.com", "static.klaviyo.com"], policyAliases: ["klaviyo"], needsConsent: true },
  { id: "convertkit", name: "Kit (ConvertKit)", category: "email", hosts: ["convertkit.com", "ck.page", "kit.com"], policyAliases: ["convertkit", "kit"], needsConsent: false },
  { id: "beehiiv", name: "beehiiv", category: "email", hosts: ["beehiiv.com", "embeds.beehiiv.com"], policyAliases: ["beehiiv"], needsConsent: false },
  { id: "mailerlite", name: "MailerLite", category: "email", hosts: ["mailerlite.com", "mlcdn.com"], policyAliases: ["mailerlite"], needsConsent: false },
  { id: "brevo", name: "Brevo (Sendinblue)", category: "email", hosts: ["brevo.com", "sibforms.com", "sendinblue.com"], policyAliases: ["brevo", "sendinblue"], needsConsent: false },
  { id: "salesforce", name: "Salesforce", category: "crm", hosts: ["salesforce.com", "force.com", "pardot.com"], policyAliases: ["salesforce", "pardot"], needsConsent: true },

  // Consent management (essential)
  { id: "cookiebot", name: "Cookiebot", category: "consent", hosts: ["consent.cookiebot.com", "consentcdn.cookiebot.com"], policyAliases: ["cookiebot", "usercentrics"], essential: true, needsConsent: false },
  { id: "onetrust", name: "OneTrust", category: "consent", hosts: ["cookielaw.org", "onetrust.com", "cdn.cookielaw.org"], policyAliases: ["onetrust"], essential: true, needsConsent: false },
  { id: "usercentrics", name: "Usercentrics", category: "consent", hosts: ["usercentrics.eu", "app.usercentrics.eu", "web.cmp.usercentrics.eu"], policyAliases: ["usercentrics"], essential: true, needsConsent: false },
  { id: "termly", name: "Termly", category: "consent", hosts: ["termly.io", "app.termly.io"], policyAliases: ["termly"], essential: true, needsConsent: false },
  { id: "iubenda", name: "iubenda", category: "consent", hosts: ["iubenda.com", "cdn.iubenda.com"], policyAliases: ["iubenda"], essential: true, needsConsent: false },
  { id: "cookieyes", name: "CookieYes", category: "consent", hosts: ["cookieyes.com", "cdn-cookieyes.com"], policyAliases: ["cookieyes"], essential: true, needsConsent: false },
  { id: "osano", name: "Osano", category: "consent", hosts: ["osano.com", "cmp.osano.com"], policyAliases: ["osano"], essential: true, needsConsent: false },
  { id: "klaro", name: "Klaro", category: "consent", inline: [/klaroConfig/], policyAliases: ["klaro"], essential: true, needsConsent: false },
  { id: "cookieconsent", name: "CookieConsent (orestbida)", category: "consent", inline: [/CookieConsent\.run\(/, /cookieconsent/i], policyAliases: [], essential: true, needsConsent: false },
  { id: "complianz", name: "Complianz", category: "consent", inline: [/complianz/i], policyAliases: ["complianz"], essential: true, needsConsent: false },
  { id: "shopify-consent", name: "Shopify cookie banner", category: "consent", inline: [/shopify-pc__banner|privacy-banner\/storefront-banner|consent-tracking-api/], policyAliases: [], essential: true, needsConsent: false },
  { id: "trustarc", name: "TrustArc", category: "consent", hosts: ["consent.trustarc.com", "trustarc.com"], policyAliases: ["trustarc"], essential: true, needsConsent: false },
  { id: "didomi", name: "Didomi", category: "consent", hosts: ["sdk.privacy-center.org", "didomi.io"], policyAliases: ["didomi"], essential: true, needsConsent: false },
  { id: "funding-choices", name: "Google Funding Choices (CMP)", category: "consent", hosts: ["fundingchoicesmessages.google.com"], policyAliases: ["google"], essential: true, needsConsent: false },

  // Video / social embeds
  { id: "youtube", name: "YouTube embeds", category: "video", hosts: ["youtube.com"], policyAliases: ["youtube", "google"], needsConsent: true },
  // Privacy-enhanced embeds don't set tracking cookies until the visitor presses play. Thumbnails (ytimg.com) are plain images.
  { id: "youtube-nocookie", name: "YouTube (privacy-enhanced embeds)", category: "video", hosts: ["youtube-nocookie.com"], policyAliases: ["youtube", "google"], needsConsent: false },
  { id: "vimeo", name: "Vimeo", category: "video", hosts: ["vimeo.com", "vimeocdn.com"], policyAliases: ["vimeo"], needsConsent: true },
  { id: "wistia", name: "Wistia", category: "video", hosts: ["wistia.com", "wistia.net"], policyAliases: ["wistia"], needsConsent: true },
  { id: "loom", name: "Loom", category: "video", hosts: ["loom.com"], policyAliases: ["loom"], needsConsent: false },
  { id: "twitter-embed", name: "X (Twitter) embeds", category: "social", hosts: ["platform.twitter.com", "platform.x.com"], policyAliases: ["twitter"], needsConsent: true },
  { id: "instagram-embed", name: "Instagram embeds", category: "social", hosts: ["instagram.com/embed", "cdninstagram.com"], policyAliases: ["instagram", "meta"], needsConsent: true },
  { id: "addthis", name: "AddThis / ShareThis", category: "social", hosts: ["addthis.com", "sharethis.com"], policyAliases: ["addthis", "sharethis"], needsConsent: true },

  // Reviews
  { id: "trustpilot", name: "Trustpilot", category: "reviews", hosts: ["trustpilot.com", "widget.trustpilot.com"], policyAliases: ["trustpilot"], needsConsent: false },
  { id: "yotpo", name: "Yotpo", category: "reviews", hosts: ["yotpo.com"], policyAliases: ["yotpo"], needsConsent: false },
  { id: "judgeme", name: "Judge.me", category: "reviews", hosts: ["judge.me"], policyAliases: ["judge.me"], needsConsent: false },
  { id: "reviewsio", name: "REVIEWS.io", category: "reviews", hosts: ["reviews.io", "reviews.co.uk"], policyAliases: ["reviews.io"], needsConsent: false },
  { id: "senja", name: "Senja", category: "reviews", hosts: ["senja.io", "widget.senja.io"], policyAliases: ["senja"], needsConsent: false },
  { id: "testimonialto", name: "Testimonial.to", category: "reviews", hosts: ["testimonial.to"], policyAliases: ["testimonial.to"], needsConsent: false },

  // CAPTCHA
  { id: "recaptcha", name: "Google reCAPTCHA", category: "captcha", hosts: ["google.com/recaptcha", "gstatic.com/recaptcha", "recaptcha.net"], inline: [/g-recaptcha/], policyAliases: ["recaptcha", "google"], essential: true, needsConsent: false },
  { id: "hcaptcha", name: "hCaptcha", category: "captcha", hosts: ["hcaptcha.com"], inline: [/h-captcha/], policyAliases: ["hcaptcha"], essential: true, needsConsent: false },
  { id: "turnstile", name: "Cloudflare Turnstile", category: "captcha", hosts: ["challenges.cloudflare.com"], policyAliases: ["cloudflare", "turnstile"], essential: true, needsConsent: false },

  // Fonts / CDN (informational)
  { id: "google-fonts", name: "Google Fonts (remote)", category: "fonts", hosts: ["fonts.googleapis.com", "fonts.gstatic.com"], policyAliases: ["google fonts", "google"], needsConsent: false },
  { id: "typekit", name: "Adobe Fonts", category: "fonts", hosts: ["use.typekit.net", "p.typekit.net"], policyAliases: ["adobe"], needsConsent: false },

  // Backends / storage / auth (front-end visible)
  { id: "supabase", name: "Supabase", category: "storage", hosts: ["supabase.co", "supabase.in"], policyAliases: ["supabase"], essential: true, needsConsent: false },
  { id: "firebase", name: "Firebase", category: "storage", hosts: ["firebaseio.com", "firebaseapp.com", "firestore.googleapis.com", "firebasestorage.googleapis.com", "identitytoolkit.googleapis.com"], inline: [/firebaseConfig|initializeApp\(\s*\{[^}]*apiKey/], policyAliases: ["firebase", "google"], essential: true, needsConsent: false },
  { id: "clerk", name: "Clerk", category: "auth", hosts: ["clerk.com", "clerk.accounts.dev"], policyAliases: ["clerk"], essential: true, needsConsent: false },
  { id: "auth0", name: "Auth0", category: "auth", hosts: ["auth0.com"], policyAliases: ["auth0", "okta"], essential: true, needsConsent: false },
  { id: "sentry", name: "Sentry", category: "analytics", hosts: ["sentry.io", "browser.sentry-cdn.com", "ingest.sentry.io"], policyAliases: ["sentry"], essential: true, needsConsent: false },
];

/** Hostname matches a vendor host pattern (suffix match, or path-prefixed hosts like facebook.com/tr). */
export function vendorForUrl(rawUrl: string): VendorDef | undefined {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return undefined;
  }
  const host = u.hostname.toLowerCase();
  const hostPath = `${host}${u.pathname}`;
  for (const v of VENDORS) {
    for (const h of v.hosts ?? []) {
      if (h.includes("/")) {
        if (hostPath.startsWith(h) || hostPath.includes(`.${h}`)) return v;
      } else if (host === h || host.endsWith(`.${h}`)) {
        return v;
      }
    }
  }
  return undefined;
}

/** Cookie names set by common analytics/advertising tools. */
export const TRACKING_COOKIE = /^(_ga|_gid|_gat|_gcl_|_fbp|_fbc|_hj|_clck|_clsk|_ttp|ttwid|ajs_|mp_|amplitude|__hstc|hubspotutk|__hssc|_uet|_pin_unauth|_pinterest|_rdt_uuid|li_|lidc|bcookie|muid|ide$|test_cookie|_scid|_sctr|_tt_|__qca|_derived_epik|_lr_|_fs_|fs_uid|ph_|_shopify_y|_shopify_s|_y$|_s$|cto_)/i;

export const VENDORS_BY_ID: Record<string, VendorDef> = Object.fromEntries(VENDORS.map((v) => [v.id, v]));
