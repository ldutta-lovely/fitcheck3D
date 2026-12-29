export const LEGAL_VERSION = '2026-12-29';
export const DEFAULT_COMPLIANCE_EMAIL = 'compliance@fitcheck3d.app';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildLegalDocuments({ contactEmail = DEFAULT_COMPLIANCE_EMAIL } = {}) {
  const candidateEmail = String(contactEmail || '').trim();
  const safeEmail = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(candidateEmail)
    ? candidateEmail
    : DEFAULT_COMPLIANCE_EMAIL;

  const docs = {
    privacy: {
      slug: 'privacy',
      title: 'FitCheck 3D — Privacy Policy',
      version: LEGAL_VERSION,
      effectiveDate: LEGAL_VERSION,
      contactEmail: safeEmail,
      summary:
        'Explains how FitCheck 3D handles account credentials, body measurement profiles, saved outfits, one-way hashed click analytics, and AI try-on studio renders.',
      sections: [
        {
          heading: '1. Data We Collect',
          body: 'When you register an account, FitCheck 3D stores your name, email address, and scrypt-hashed password. Body measurement profiles (height, weight, shape, fit preference, and optional chest/waist/hip measurements) and saved outfit snapshots are stored strictly scoped to your account.',
        },
        {
          heading: '2. Virtual Try-On Privacy',
          body: 'AI try-on previews use neutral studio mannequin references mapped to generalized build bands (slender, balanced, curvy, plus) alongside retail garment metadata. No personal facial photos or biometric templates are collected or sold.',
        },
        {
          heading: '3. Affiliate Click Analytics & IP Hashing',
          body: 'When you click an outbound retailer link, we log the retailer platform, product title, price, recommended size, generated tracking subId, and a salted one-way SHA-256 hash of the IP address. Raw client IP addresses are not persisted in analytics tables.',
        },
        {
          heading: '4. Security & Data Deletion',
          body: `All traffic uses parameterized database queries, SSRF-validated external image proxies, and signed JWT tokens. You can delete saved profiles and looks anytime via the API or request account deletion by emailing ${safeEmail}.`,
        },
      ],
    },
    terms: {
      slug: 'terms',
      title: 'FitCheck 3D — Terms of Use',
      version: LEGAL_VERSION,
      effectiveDate: LEGAL_VERSION,
      contactEmail: safeEmail,
      summary:
        'Covers acceptable API/app usage, brand size chart advisory disclaimers, daily AI try-on quotas, and third-party retailer checkout terms.',
      sections: [
        {
          heading: '1. Fit & Size Guidance Disclaimer',
          body: 'Brand size recommendations and virtual try-on previews are informational estimates computed from published retailer centimeter charts and fabric assumptions. Actual garment fit may vary by cut, shrinkage, and manufacturing tolerances.',
        },
        {
          heading: '2. Fair Use, Quotas & Rate Limits',
          body: 'Automated scraping, abuse of URL parsing or AI try-on endpoints beyond published daily quotas, or attempts to probe private network addresses are prohibited and enforced via rate limits and SSRF controls.',
        },
        {
          heading: '3. Third-Party Retailers',
          body: 'Purchases, pricing changes, returns, shipping, and warranties are governed strictly by the destination e-commerce platform (Myntra, Amazon India, Flipkart, Meesho, Ajio). FitCheck 3D is not the merchant of record.',
        },
        {
          heading: '4. Intellectual Property & Contact',
          body: `Retailer logos, product photography, and trademarks remain the property of their respective owners. Compliance inquiries may be directed to ${safeEmail}.`,
        },
      ],
    },
    'affiliate-disclosure': {
      slug: 'affiliate-disclosure',
      title: 'FitCheck 3D — Affiliate & Partner Disclosure',
      version: LEGAL_VERSION,
      effectiveDate: LEGAL_VERSION,
      contactEmail: safeEmail,
      disclosureStatement:
        'FitCheck 3D participates in affiliate marketing programs. When you click retailer links on FitCheck 3D and complete a qualifying purchase, we may earn a commission at zero extra cost to you.',
      networks: [
        { platform: 'amazon', program: 'Amazon Associates India', attributionParam: 'tag' },
        { platform: 'myntra', program: 'Cuelinks Smart Deep-Link', attributionParam: 'pid' },
        { platform: 'ajio', program: 'Cuelinks Smart Deep-Link', attributionParam: 'pid' },
        { platform: 'flipkart', program: 'Admitad Affiliate Network', attributionParam: 'ulp' },
        { platform: 'meesho', program: 'Meesho Creator / EarnKaro', attributionParam: 'creator' },
      ],
      sections: [
        {
          heading: '1. FTC & ASCI Disclosure',
          body: 'In accordance with FTC 16 CFR Part 255 and ASCI influencer/affiliate guidelines, FitCheck 3D clearly discloses material commercial connections whenever recommending apparel links across Myntra, Amazon India, Flipkart, Meesho, and Ajio.',
        },
        {
          heading: '2. Independence of Fit Scoring',
          body: 'Brand size calculations, body-band fit scores, and fit-bar indicators are derived mathematically from body measurements and brand charts—never altered by affiliate commission rates.',
        },
        {
          heading: '3. Link Attribution',
          body: `Outbound links carry network tracking parameters and anonymized subId tags strictly for conversion attribution and fraud prevention. Partner reviewers may contact ${safeEmail} for verification.`,
        },
      ],
    },
  };

  return docs;
}

export function renderLegalDocumentHtml(doc) {
  const safeTitle = escapeHtml(doc.title);
  const safeSummary = escapeHtml(doc.summary || doc.disclosureStatement || '');
  const safeEmail = escapeHtml(doc.contactEmail);
  const safeVersion = escapeHtml(doc.version);
  const sectionsHtml = (doc.sections || [])
    .map(
      (sec) => `
      <section style="margin-top: 24px;">
        <h2 style="font-size: 18px; color: #0f172a; margin-bottom: 8px;">${escapeHtml(sec.heading)}</h2>
        <p style="line-height: 1.65; color: #334155; margin: 0;">${escapeHtml(sec.body)}</p>
      </section>`
    )
    .join('\n');

  const bannerHtml = doc.disclosureStatement
    ? `<div style="background: #fef3c7; border: 1px solid #f59e0b; padding: 14px 16px; border-radius: 8px; color: #78350f; margin: 16px 0; font-weight: 500;">${escapeHtml(
        doc.disclosureStatement
      )}</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
</head>
<body style="font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 32px 16px;">
  <main style="max-width: 760px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 32px;">
    <p style="font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #64748b; margin: 0 0 8px;">FitCheck 3D Compliance • Version ${safeVersion}</p>
    <h1 style="font-size: 26px; margin: 0 0 12px; color: #0f172a;">${safeTitle}</h1>
    <p style="line-height: 1.6; color: #475569; margin: 0 0 16px;">${safeSummary}</p>
    ${bannerHtml}
    ${sectionsHtml}
    <footer style="margin-top: 32px; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 13px; color: #64748b;">
      Contact: <a href="mailto:${safeEmail}" style="color: #0284c7;">${safeEmail}</a>
    </footer>
  </main>
</body>
</html>`;
}
