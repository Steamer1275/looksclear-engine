import type { Rule } from "../types";
import { FINES, L } from "./sources";

const ALL = ["UK", "EU", "US", "US-STATE"] as const;

export const privacyRules: Rule[] = [
  {
    id: "PRV-001",
    category: "privacy",
    title: "No privacy policy found",
    description:
      "Any site that collects personal data, including analytics cookies, email signups or contact forms, must tell people what it collects, why and what their rights are. We couldn't find a privacy policy linked from the pages we scanned.",
    severity: "critical",
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "passive", detector: "privacy.policy_missing" },
    laws: [L.ukGdprArt13, L.euGdprArt13, L.ccpa, L.icoInformed],
    consequence: {
      summary:
        "Regulators treat a missing privacy notice as a basic transparency failure. App stores, Stripe and ad platforms also require a privacy policy URL and can reject or suspend accounts without one.",
      fine: FINES.ukGdpr,
      platform: "Apple, Google Play, Meta Ads and Google Ads all require a privacy policy URL.",
    },
    fix: {
      summary: "Publish a privacy policy written for your product and link it in the footer of every page.",
      steps: [
        "List every kind of personal data you collect (forms, accounts, analytics, payments, AI features).",
        "For each, write down why you collect it, your lawful basis (UK/EU) and how long you keep it.",
        "Name every third party that receives data (hosting, analytics, email, payments, AI providers).",
        "Explain people's rights and how to use them, with a contact email.",
        "Link the policy from your footer and from every form that collects personal data.",
      ],
      template: "privacy_policy",
    },
  },
  {
    id: "PRV-002",
    category: "privacy",
    title: "Privacy policy is hard to find",
    description:
      "Your privacy policy exists but isn't linked from the homepage. Privacy information has to be easy to access, which in practice means a link on every page, usually in the footer.",
    severity: "medium",
    jurisdictions: ["UK", "EU", "US-STATE"],
    packs: ["core"],
    detection: { method: "passive", detector: "privacy.policy_not_on_home" },
    laws: [L.ukGdprArt13, L.euGdprArt13, L.ccpa],
    consequence: {
      summary:
        "Hard-to-find notices are treated as not meeting the transparency requirement. CCPA regulations require a conspicuous link on the homepage.",
    },
    fix: {
      summary: "Add a 'Privacy' link to your site-wide footer.",
      steps: ["Add a footer link labelled 'Privacy policy' to every page.", "Link to it again from signup, checkout and contact forms."],
    },
  },
  {
    id: "PRV-003",
    category: "privacy",
    title: "Privacy policy has no date or looks out of date",
    description:
      "A privacy policy should say when it was last updated. Policies older than about two years often miss new tools, processors and law changes such as the UK Data (Use and Access) Act 2025.",
    severity: "medium",
    jurisdictions: ["UK", "EU", "US-STATE"],
    packs: ["core"],
    detection: { method: "passive", detector: "privacy.policy_outdated", params: { maxAgeMonths: 24 } },
    laws: [L.ukGdprArt13, L.ccpa],
    consequence: {
      summary: "The CCPA requires the policy to be updated at least every 12 months. An undated policy makes it hard to show it reflects what you actually do.",
    },
    fix: {
      summary: "Review the policy against what the site does today and add a 'Last updated' date.",
      steps: [
        "Compare the policy with the third parties this scan found on your site.",
        "Update anything that has changed and add 'Last updated: <date>' at the top.",
        "Set a calendar reminder to review it at least every 12 months.",
      ],
    },
  },
  {
    id: "PRV-004",
    category: "privacy",
    title: "Privacy policy looks like an unedited template",
    description:
      "We found placeholder text or generator boilerplate in your privacy policy. A generic template rarely matches what your product really does, which is what the law requires it to describe.",
    severity: "medium",
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "passive", detector: "privacy.policy_template" },
    laws: [L.ukGdprArt13, L.euGdprArt13, L.ftcAct],
    consequence: {
      summary: "A policy that doesn't describe your real practices can be misleading. The FTC has acted against companies whose privacy statements didn't match reality.",
    },
    fix: {
      summary: "Replace placeholders and rewrite the generic sections to match your product.",
      steps: ["Search the policy for brackets, 'insert', 'your company' and similar placeholders.", "Rewrite each section to describe your actual data flows."],
      template: "privacy_policy",
    },
  },
  {
    id: "PRV-005",
    category: "privacy",
    title: "Privacy policy is missing required information",
    description:
      "UK and EU law lists what a privacy notice must contain: who you are, what you collect, why, your lawful basis, how long you keep it, who you share it with, international transfers and people's rights. US state laws add their own list.",
    severity: "high",
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "ai", detector: "privacy.policy_elements" },
    laws: [L.ukGdprArt13, L.euGdprArt13, L.ccpa, L.icoInformed],
    consequence: {
      summary: "Missing required information is one of the most common findings in ICO and EU regulator reviews of small businesses.",
      fine: FINES.ukGdprStandard,
    },
    fix: {
      summary: "Add a section for each missing item listed in the evidence.",
      steps: [
        "Add a section for each missing element shown below.",
        "Use plain English and short headings so people can find each part.",
        "Keep it specific: name the tools and the retention periods.",
      ],
      template: "privacy_policy",
    },
  },
  {
    id: "PRV-006",
    category: "privacy",
    title: "Third parties on your site aren't named in your privacy policy",
    description:
      "We detected scripts from third parties that receive visitors' data (for example analytics, advertising, chat or AI tools), but your privacy policy doesn't mention them.",
    severity: "high",
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "passive", detector: "privacy.undisclosed_vendors" },
    laws: [L.ukGdprArt13, L.euGdprArt13, L.ccpa],
    consequence: {
      summary: "Sharing data with recipients you haven't disclosed breaks transparency rules and, in California, can count as an undisclosed 'sale' or 'share'.",
      lawsuit: "Undisclosed pixels and trackers are a frequent basis for US class actions.",
    },
    fix: {
      summary: "Name each third party listed below, what it receives and why.",
      steps: [
        "Add each vendor below to a 'Who we share data with' section.",
        "Say what data each one receives and for what purpose.",
        "Remove any script you no longer use instead of documenting it.",
      ],
      template: "privacy_policy",
    },
  },
  {
    id: "PRV-007",
    category: "privacy",
    title: "No 'Do Not Sell or Share My Personal Information' link",
    description:
      "Your site loads advertising or cross-site tracking tools. Under California and several other US state laws this usually counts as 'selling' or 'sharing' personal data, which needs an opt-out link and support for the Global Privacy Control signal.",
    severity: "medium",
    jurisdictions: ["US-STATE"],
    packs: ["core"],
    detection: { method: "passive", detector: "privacy.no_dns_link" },
    laws: [L.ccpa135, L.cppaRegs, L.gpc],
    consequence: {
      summary:
        "The California Attorney General and Privacy Protection Agency have brought enforcement actions over missing opt-out links and ignoring GPC. Thresholds apply, so check whether the CCPA covers your business.",
    },
    fix: {
      summary: "Add an opt-out link in the footer and honour the Global Privacy Control signal.",
      steps: [
        "Check whether you meet a US state law threshold (for CCPA: revenue, volume of consumers, or share of revenue from selling data).",
        "If you do, add a 'Do Not Sell or Share My Personal Information' or 'Your Privacy Choices' link to the footer.",
        "Configure your consent tool to treat a GPC signal (navigator.globalPrivacyControl) as an opt-out.",
      ],
      code: {
        language: "js",
        snippet: "if (navigator.globalPrivacyControl) {\n  // treat as opt-out of sale/sharing: don't load ad pixels\n  consent.set({ advertising: false });\n}",
      },
    },
  },
  {
    id: "PRV-008",
    category: "privacy",
    title: "Forms ask for more personal data than they seem to need",
    description:
      "One or more forms ask for details such as date of birth, phone number or gender without an obvious reason. Data protection law says you should only collect what you need.",
    severity: "low",
    jurisdictions: ["UK", "EU"],
    packs: ["core"],
    detection: { method: "passive", detector: "privacy.excessive_form_fields" },
    laws: [L.ukGdprArt5, L.euGdpr],
    consequence: { summary: "Collecting unnecessary data increases your breach impact and can breach the data minimisation principle." },
    fix: {
      summary: "Remove the fields you don't need, or make them optional and explain why you ask.",
      steps: ["For each field listed, decide whether you really need it.", "Remove it, or mark it optional and add a short reason next to it."],
    },
  },
  {
    id: "PRV-009",
    category: "privacy",
    title: "Signup or contact form has no privacy notice",
    description:
      "Forms that collect personal data should tell people, at that moment, how it will be used and link to the privacy policy.",
    severity: "medium",
    jurisdictions: ["UK", "EU", "US-STATE"],
    packs: ["core"],
    detection: { method: "passive", detector: "privacy.form_no_notice" },
    laws: [L.ukGdprArt13, L.euGdprArt13, L.cppaRegs],
    consequence: { summary: "Information must be given at the point of collection. CCPA regulations require a 'notice at collection'." },
    fix: {
      summary: "Add one line under the form linking to your privacy policy.",
      steps: ["Under each form add: 'We'll use your details to <purpose>. See our privacy policy.'", "Link 'privacy policy' to the policy page."],
      code: { language: "html", snippet: '<p class="form-note">We use your email to send your report. See our <a href="/privacy">privacy policy</a>.</p>' },
    },
  },
  {
    id: "PRV-010",
    category: "privacy",
    title: "Sensitive data collected without explicit consent",
    description:
      "A form appears to collect sensitive data such as health information, biometrics, precise location, sexual orientation, religion or ethnicity. These are special category data in UK/EU law and 'sensitive personal information' under US state laws, which need extra protection and usually explicit consent.",
    severity: "high",
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "passive", detector: "privacy.sensitive_fields" },
    laws: [L.ukGdprArt9, L.euGdprArt9, L.mhmda, L.ccpa],
    consequence: {
      summary: "Processing special category data without a valid condition is treated as a serious breach. Washington's My Health My Data Act gives consumers a private right of action.",
      fine: FINES.ukGdpr,
      lawsuit: "Washington's My Health My Data Act allows consumers to sue directly.",
    },
    fix: {
      summary: "Add an explicit, unticked consent checkbox and a short explanation before collecting sensitive data.",
      steps: [
        "Confirm you need this data at all.",
        "Add a separate, unticked checkbox: 'I agree to <company> using my health information to <purpose>'.",
        "Record the consent and allow people to withdraw it.",
        "Do a data protection impact assessment (DPIA).",
      ],
    },
  },
  {
    id: "PRV-011",
    category: "privacy",
    title: "No clear way to delete an account or data",
    description:
      "Your site has accounts, but we couldn't find a way for people to delete their account or ask for their data to be erased. This is a legal right and an Apple and Google Play requirement for apps.",
    severity: "medium",
    jurisdictions: [...ALL],
    packs: ["core"],
    detection: { method: "passive", detector: "privacy.no_deletion_route" },
    laws: [L.ukGdprArt17, L.ccpa, L.appleGuidelines, L.playDeletion],
    consequence: {
      summary: "Apps without in-app account deletion can be rejected or removed from the App Store and Google Play.",
      platform: "Apple App Review 5.1.1(v) and Google Play both require account deletion.",
    },
    fix: {
      summary: "Add a 'Delete account' option in settings and explain it in the privacy policy.",
      steps: ["Add a 'Delete my account' button in account settings.", "Explain what is deleted and how long it takes.", "Publish a web page that explains how to request deletion (Google Play needs a URL)."],
    },
  },
  {
    id: "PRV-012",
    category: "privacy",
    title: "No sign of ICO registration (UK)",
    description:
      "Most UK organisations that process personal data must pay the ICO data protection fee. Many show their registration number in the privacy policy. We didn't find one, so check whether you need to pay.",
    severity: "low",
    jurisdictions: ["UK"],
    packs: ["core"],
    detection: { method: "passive", detector: "privacy.no_ico_reference" },
    laws: [L.icoFee, L.dpa2018],
    consequence: { summary: "The ICO can issue fixed penalties for not paying the data protection fee. Some organisations are exempt; use the ICO self-assessment." },
    fix: {
      summary: "Check whether you need to pay the data protection fee and add your registration number to the policy.",
      steps: ["Use the ICO's fee self-assessment tool.", "If you need to pay, register and add 'ICO registration number: ZA…' to your privacy policy."],
    },
  },
  {
    id: "PRV-013",
    category: "privacy",
    title: "No UK or EU representative named",
    description:
      "You're based outside the UK or EU but offer services to people there. Unless an exemption applies, you need to appoint a representative in the UK and/or EU and name them in your privacy policy.",
    severity: "low",
    jurisdictions: ["UK", "EU"],
    packs: ["core"],
    detection: { method: "questionnaire", detector: "privacy.no_representative" },
    laws: [L.ukGdprArt27, L.euGdprArt27],
    consequence: { summary: "Regulators have fined non-EU companies for failing to appoint a representative." },
    fix: {
      summary: "Check the Article 27 exemption, then appoint a representative if needed.",
      steps: ["Check whether your processing is occasional and low risk (the exemption).", "If not, appoint a representative service and add their contact details to the policy."],
    },
  },
];

export const cookieRules: Rule[] = [
  {
    id: "CKE-001",
    category: "cookies",
    title: "Tracking starts before visitors consent",
    description:
      "When we loaded your page without clicking anything, non-essential cookies were set or tracking requests were sent (for example analytics or advertising). In the UK and EU these need consent first.",
    severity: "critical",
    jurisdictions: ["UK", "EU"],
    packs: ["core"],
    detection: { method: "browser", detector: "cookies.trackers_before_consent" },
    laws: [L.pecr, L.eprivacy, L.icoCookies, L.icoCookieExceptions],
    consequence: {
      summary:
        "Cookie compliance is an active ICO enforcement priority: in 2025 the ICO reviewed the UK's top 1,000 websites and issued preliminary enforcement notices to sites setting trackers before consent. EU regulators (CNIL, AEPD) have issued many cookie fines. Since February 2026 UK law allows some limited analytics without consent under strict conditions, but advertising, session replay and cross-site tracking still need consent, and EU law still requires it.",
      fine: FINES.pecr,
    },
    fix: {
      summary: "Block every non-essential script until the visitor clicks 'Accept'.",
      steps: [
        "Use a consent tool (or your own banner) that loads analytics and ad scripts only after consent.",
        "Change tracker <script> tags to type=\"text/plain\" data-category=\"analytics\" so they don't run until allowed.",
        "If you use Google tags, set Consent Mode defaults to 'denied' before the tag loads.",
        "Re-run this scan to confirm nothing fires on first load.",
      ],
      code: {
        language: "html",
        snippet:
          "<script>\n  window.dataLayer = window.dataLayer || [];\n  function gtag(){dataLayer.push(arguments);}\n  gtag('consent', 'default', {\n    ad_storage: 'denied', analytics_storage: 'denied',\n    ad_user_data: 'denied', ad_personalization: 'denied'\n  });\n</script>",
      },
    },
  },
  {
    id: "CKE-002",
    category: "cookies",
    title: "No cookie banner, but non-essential trackers are present",
    description: "Your site loads analytics, advertising or session-replay tools but shows no way to accept or refuse them.",
    severity: "high",
    jurisdictions: ["UK", "EU"],
    packs: ["core"],
    detection: { method: "passive", detector: "cookies.no_banner" },
    laws: [L.pecr, L.eprivacy, L.icoCookies],
    consequence: { summary: "Without a consent mechanism, every non-essential cookie is set without consent.", fine: FINES.pecr },
    fix: {
      summary: "Add a consent banner with equally prominent Accept and Reject buttons, or switch to cookieless analytics.",
      steps: [
        "Consider whether you need these tools at all. Cookieless analytics such as Plausible or Fathom may not need a banner.",
        "Otherwise add a banner with 'Accept all' and 'Reject all' at the same size and prominence.",
        "Load trackers only after 'Accept'.",
      ],
    },
  },
  {
    id: "CKE-003",
    category: "cookies",
    title: "Cookie banner makes rejecting harder than accepting",
    description:
      "Your banner has an 'Accept' button but no equally easy 'Reject' option on the first layer. UK and EU regulators say refusing must be as easy as accepting.",
    severity: "high",
    jurisdictions: ["UK", "EU"],
    packs: ["core"],
    detection: { method: "browser", detector: "cookies.no_reject" },
    laws: [L.pecr, L.icoCookies, L.eprivacy],
    consequence: { summary: "The ICO and CNIL have specifically targeted banners without a 'Reject all' option on the first layer.", fine: FINES.pecr },
    fix: {
      summary: "Put a 'Reject all' button next to 'Accept all', with the same size, colour weight and wording style.",
      steps: ["Add 'Reject all' to the first layer of the banner.", "Make both buttons the same size and visual weight.", "Keep 'Manage preferences' as a third, optional link."],
    },
  },
  {
    id: "CKE-004",
    category: "cookies",
    title: "Consent is assumed or pre-ticked",
    description:
      "Wording like 'by continuing to browse you accept cookies', or pre-ticked cookie categories, doesn't count as valid consent. Consent has to be a clear, active choice.",
    severity: "medium",
    jurisdictions: ["UK", "EU"],
    packs: ["core"],
    detection: { method: "passive", detector: "cookies.implied_consent" },
    laws: [L.pecr, L.eprivacy, L.ukGdpr],
    consequence: { summary: "The CJEU ruled in Planet49 (2019) that pre-ticked boxes are not valid consent." },
    fix: {
      summary: "Remove implied-consent wording and untick all non-essential categories by default.",
      steps: ["Remove 'by continuing to use this site' wording.", "Make every non-essential category off by default."],
    },
  },
  {
    id: "CKE-005",
    category: "cookies",
    title: "No cookie policy",
    description: "Your site sets cookies or uses trackers, but we couldn't find a cookie policy explaining what they are, what they do and how long they last.",
    severity: "medium",
    jurisdictions: ["UK", "EU"],
    packs: ["core"],
    detection: { method: "passive", detector: "cookies.policy_missing" },
    laws: [L.pecr, L.icoCookies],
    consequence: { summary: "PECR requires 'clear and comprehensive information' about cookies." },
    fix: {
      summary: "Publish a cookie policy listing each cookie, its purpose, provider and duration.",
      steps: ["List each cookie found by this scan.", "Group them as strictly necessary, analytics, functional or advertising.", "Link it from the banner and the footer."],
      template: "cookie_policy",
    },
  },
  {
    id: "CKE-006",
    category: "cookies",
    title: "Cookie policy doesn't match the cookies actually used",
    description: "Some tools we detected aren't mentioned in your cookie or privacy policy.",
    severity: "medium",
    jurisdictions: ["UK", "EU"],
    packs: ["core"],
    detection: { method: "passive", detector: "cookies.policy_mismatch" },
    laws: [L.pecr, L.icoCookies],
    consequence: { summary: "Inaccurate cookie information means consent isn't informed, so it may not be valid." },
    fix: { summary: "Add the missing tools to your cookie policy, or remove the tools.", steps: ["Add each tool listed below to the cookie table.", "Remove scripts you no longer use."], template: "cookie_policy" },
  },
  {
    id: "CKE-007",
    category: "cookies",
    title: "Session-replay tool records visitors",
    description:
      "Tools like Hotjar, Microsoft Clarity, FullStory or LogRocket record how visitors move, click and type. On pages with forms this can capture what people type, which is a growing source of US wiretapping lawsuits.",
    severity: "high",
    jurisdictions: ["UK", "EU", "US-STATE"],
    packs: ["core"],
    detection: { method: "passive", detector: "cookies.session_replay" },
    laws: [L.cipa, L.pecr, L.ukGdpr],
    consequence: {
      summary: "Session replay needs consent in the UK/EU. In the US, plaintiffs have sued under state wiretap laws such as California's CIPA.",
      lawsuit: "CIPA §637.2 allows statutory damages per violation, which is why session-replay class actions are common.",
    },
    fix: {
      summary: "Load session replay only after consent, mask all form inputs, and disclose it.",
      steps: ["Load the tool only after analytics consent.", "Turn on input masking for every field (especially payment, health and passwords).", "Exclude checkout and account pages.", "Name the tool in your privacy policy."],
    },
  },
  {
    id: "CKE-008",
    category: "cookies",
    title: "Advertising pixels load without consent controls",
    description: "Meta Pixel, TikTok Pixel, Google Ads or similar advertising tags are on your page. These share visitor data with ad platforms and need consent in the UK and EU.",
    severity: "high",
    jurisdictions: ["UK", "EU", "US-STATE"],
    packs: ["core"],
    detection: { method: "passive", detector: "cookies.ad_pixels" },
    laws: [L.pecr, L.eprivacy, L.ccpa],
    consequence: {
      summary: "Pixels on health, finance or children's pages carry extra risk. In the US, Meta Pixel use has led to large class actions.",
      lawsuit: "Pixel-based class actions often rely on the Video Privacy Protection Act and state wiretap laws.",
    },
    fix: {
      summary: "Load ad pixels only after advertising consent, and honour opt-outs.",
      steps: ["Gate each pixel behind advertising consent.", "Don't load pixels on pages about health, finance or children.", "Disclose each pixel in your privacy policy."],
    },
  },
  {
    id: "CKE-010",
    category: "cookies",
    title: "Trackers still run after visitors reject cookies",
    description:
      "We used your cookie banner's own buttons in a fresh browser: we clicked 'Reject all' (and, separately, switched every optional category off and saved). Analytics or advertising requests were still sent, or tracking cookies were set, afterwards.",
    severity: "critical",
    jurisdictions: ["UK", "EU"],
    packs: ["core"],
    detection: { method: "browser", detector: "cookies.trackers_after_reject" },
    laws: [L.pecr, L.eprivacy, L.icoCookies],
    consequence: {
      summary:
        "A refusal that doesn't stop tracking means consent was never valid, and regulators treat it as seriously as having no banner. The ICO and CNIL have both acted against banners whose reject option didn't work.",
      fine: FINES.pecr,
    },
    fix: {
      summary: "Make 'Reject all' and saved preferences actually block every non-essential script and cookie.",
      steps: [
        "Open your site in a private window, click 'Reject all', and watch the Network tab: nothing from analytics or ad vendors should load.",
        "Tag each tracker with its consent category in your consent tool, so it only runs when that category is allowed.",
        "If you use Google tags, update Consent Mode to 'denied' when the visitor rejects, and don't load other tags directly.",
        "Re-run this scan to confirm nothing fires after rejecting.",
      ],
    },
  },
  {
    id: "CKE-011",
    category: "cookies",
    title: "Cookie choice isn't remembered after reload",
    description: "After we made a choice in your cookie banner and reloaded the page, the banner appeared again. Visitors who are asked again on every page tend to give up and click 'Accept'.",
    severity: "low",
    jurisdictions: ["UK", "EU"],
    packs: ["core"],
    detection: { method: "browser", detector: "cookies.choice_not_remembered" },
    laws: [L.icoCookies, L.eprivacy],
    consequence: { summary: "Repeated prompts can be seen as nudging visitors towards consent, which regulators count against a banner's design." },
    fix: {
      summary: "Store the visitor's choice (in a strictly necessary cookie) and respect it on every page.",
      steps: ["Check your consent tool's cookie is set when a choice is made.", "Make sure the cookie's domain and path cover the whole site.", "Reload in a private window to confirm the banner stays closed."],
    },
  },
  {
    id: "CKE-009",
    category: "cookies",
    title: "Browser fingerprinting detected",
    description: "A script on your page appears to identify devices by fingerprinting (for example FingerprintJS or canvas fingerprinting). This needs consent just like cookies.",
    severity: "high",
    jurisdictions: ["UK", "EU"],
    packs: ["core"],
    detection: { method: "passive", detector: "cookies.fingerprinting" },
    laws: [L.pecr, L.icoCookies, L.eprivacy],
    consequence: { summary: "The ICO has said fingerprinting for tracking is not acceptable without consent and is harder for users to control than cookies." },
    fix: { summary: "Remove fingerprinting, or restrict it to fraud prevention you can justify and disclose.", steps: ["Identify why the script is there.", "If it's for tracking, remove it.", "If it's for fraud prevention, document the legitimate interest and disclose it."] },
  },
];
