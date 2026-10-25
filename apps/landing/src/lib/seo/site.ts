export const SITE_URL = "https://reintersect.com";

export const SITE_NAME = "Reintersect";

export const CONTACT_EMAIL = "hello@reintersect.com";

export const X_URL = "https://x.com/reintersect";

export const LINKEDIN_URL = "https://linkedin.com/company/reintersect";

export const POSTAL_ADDRESS = "21 Geary St, STE 650 Suite #534, San Francisco, CA, 94108, US";

export const siteUrl = (path: string) => new URL(path, SITE_URL).href;
