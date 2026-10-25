import type { AboutPerson, JsonLdSchema, SeoPage } from "./types";
import { ABOUT_COPY } from "$lib/copy/about";
import { FAQ_COPY } from "$lib/copy/home";
import { SITE_META } from "$lib/copy/site";
import {
  ABOUT_PAGE,
  COMPARE_SLACK_PAGE,
  DESKTOP_PAGE,
  HOME_PAGE,
  INTEGRATIONS_PAGE,
} from "./pages";
import { segmentText } from "./segments";
import { CONTACT_EMAIL, LINKEDIN_URL, SITE_NAME, siteUrl, X_URL } from "./site";

const ORGANIZATION_ID = siteUrl("/#organization");

const WEBSITE_ID = siteUrl("/#website");

export const ORGANIZATION_JSON_LD = {
  "@type": "Organization",
  "@id": ORGANIZATION_ID,
  name: SITE_NAME,
  url: HOME_PAGE.url,
  description: SITE_META.organizationDescription,
  email: CONTACT_EMAIL,
  logo: {
    "@type": "ImageObject",
    url: siteUrl("/pwa-512x512.png"),
    width: 512,
    height: 512,
  },
  sameAs: [X_URL, LINKEDIN_URL],
  address: {
    "@type": "PostalAddress",
    streetAddress: "21 Geary St, STE 650 Suite #534",
    addressLocality: "San Francisco",
    addressRegion: "CA",
    postalCode: "94108",
    addressCountry: "US",
  },
};

export const WEBSITE_JSON_LD = {
  "@type": "WebSite",
  "@id": WEBSITE_ID,
  url: HOME_PAGE.url,
  name: SITE_NAME,
  description: SITE_META.organizationDescription,
  inLanguage: "en",
  publisher: { "@id": ORGANIZATION_ID },
};

const personJsonLdId = (person: AboutPerson) => `${ABOUT_PAGE.url}#${person.id}`;

export const personJsonLd = (person: AboutPerson) => ({
  "@type": "Person",
  "@id": personJsonLdId(person),
  name: person.name,
  jobTitle: person.role,
  description: person.line,
  url: ABOUT_PAGE.url,
  worksFor: { "@id": ORGANIZATION_ID },
});

export const FAQ_PAGE_JSON_LD = {
  "@type": "FAQPage",
  "@id": `${HOME_PAGE.url}#faq`,
  url: HOME_PAGE.url,
  name: FAQ_COPY.heading,
  mainEntity: FAQ_COPY.items.map((item) => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: { "@type": "Answer", text: segmentText(item.answer) },
  })),
};

export const HOME_JSON_LD = [
  ORGANIZATION_JSON_LD,
  WEBSITE_JSON_LD,
  FAQ_PAGE_JSON_LD,
] satisfies JsonLdSchema;

export const ABOUT_JSON_LD = [
  {
    ...ORGANIZATION_JSON_LD,
    founder: ABOUT_COPY.people.map((person) => ({ "@id": personJsonLdId(person) })),
  },
  WEBSITE_JSON_LD,
  ...ABOUT_COPY.people.map(personJsonLd),
] satisfies JsonLdSchema;

const webPageJsonLd = <Type extends "WebPage" | "CollectionPage">(page: SeoPage, type: Type) => ({
  "@type": type,
  "@id": `${page.url}#webpage`,
  url: page.url,
  name: page.title,
  description: page.description,
  inLanguage: "en",
  dateModified: page.revision,
  isPartOf: { "@id": WEBSITE_ID },
  publisher: { "@id": ORGANIZATION_ID },
});

export const COMPARE_SLACK_WEB_PAGE_JSON_LD = webPageJsonLd(COMPARE_SLACK_PAGE, "WebPage");

export const COMPARE_SLACK_JSON_LD = [
  ORGANIZATION_JSON_LD,
  WEBSITE_JSON_LD,
  COMPARE_SLACK_WEB_PAGE_JSON_LD,
] satisfies JsonLdSchema;

export const INTEGRATIONS_COLLECTION_PAGE_JSON_LD = webPageJsonLd(
  INTEGRATIONS_PAGE,
  "CollectionPage",
);

export const INTEGRATIONS_JSON_LD = [
  ORGANIZATION_JSON_LD,
  WEBSITE_JSON_LD,
  INTEGRATIONS_COLLECTION_PAGE_JSON_LD,
] satisfies JsonLdSchema;

export const DESKTOP_WEB_PAGE_JSON_LD = webPageJsonLd(DESKTOP_PAGE, "WebPage");

export const DESKTOP_JSON_LD = [
  ORGANIZATION_JSON_LD,
  WEBSITE_JSON_LD,
  DESKTOP_WEB_PAGE_JSON_LD,
] satisfies JsonLdSchema;
