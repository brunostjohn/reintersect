export type {
  AboutPerson,
  JsonLdSchema,
  MarkdownLink,
  RouteHead,
  SeoPage,
  SeoPath,
  ShareImage,
} from "./types";
export {
  ABOUT_META_TAGS,
  COMPARE_SLACK_META_TAGS,
  DESKTOP_META_TAGS,
  errorMetaTags,
  HOME_META_TAGS,
  INTEGRATIONS_META_TAGS,
  pageMetaTags,
  routeHead,
} from "./head";
export {
  ABOUT_JSON_LD,
  COMPARE_SLACK_JSON_LD,
  COMPARE_SLACK_WEB_PAGE_JSON_LD,
  DESKTOP_JSON_LD,
  DESKTOP_WEB_PAGE_JSON_LD,
  FAQ_PAGE_JSON_LD,
  HOME_JSON_LD,
  INTEGRATIONS_COLLECTION_PAGE_JSON_LD,
  INTEGRATIONS_JSON_LD,
  ORGANIZATION_JSON_LD,
  personJsonLd,
  WEBSITE_JSON_LD,
} from "./json-ld";
export {
  ABOUT_PAGE,
  COMPARE_SLACK_PAGE,
  DESKTOP_PAGE,
  HOME_PAGE,
  HOMEPAGE_CONTENT_REVISION,
  INTEGRATIONS_PAGE,
  SEO_PAGES,
  SHARE_IMAGE,
} from "./pages";
export { copyLinkHref, segmentMarkdown, segmentText } from "./segments";
export {
  CONTACT_EMAIL,
  LINKEDIN_URL,
  POSTAL_ADDRESS,
  SITE_NAME,
  SITE_URL,
  siteUrl,
  X_URL,
} from "./site";
