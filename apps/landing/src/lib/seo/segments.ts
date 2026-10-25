import type { CopyLinkTarget, CopyText } from "$lib/copy/types";
import type { SeoPath } from "./types";
import { DEVELOPERS_HREF, SIGN_IN_HREF, TALK_HREF } from "$lib/links";
import { CONTACT_EMAIL, siteUrl } from "./site";

const COPY_LINK_HREFS: Record<CopyLinkTarget, string> = {
  talk: TALK_HREF,
  signup: SIGN_IN_HREF,
  email: `mailto:${CONTACT_EMAIL}`,
  developers: DEVELOPERS_HREF,
  "about-backers": "/about#backers",
  "integrations-built-in": "/integrations#built-in",
  compare: "/compare/slack",
  "compare-side-by-side": "/compare/slack#side-by-side",
  "compare-moving": "/compare/slack#moving-over",
};

export const copyLinkHref = (target: CopyLinkTarget) => COPY_LINK_HREFS[target];

export const linksWithinPage = (target: CopyLinkTarget, path: string) =>
  COPY_LINK_HREFS[target].split("#")[0] === path;

export const copySegments = (text: CopyText) => (typeof text === "string" ? [text] : text);

export const segmentText = (text: CopyText) =>
  copySegments(text)
    .map((segment) => (typeof segment === "string" ? segment : segment.text))
    .join("");

const markdownLink = (text: string, href: string) =>
  `[${text}](${href.startsWith("/") ? siteUrl(href) : href})`;

export const segmentMarkdown = (text: CopyText, path?: SeoPath) =>
  copySegments(text)
    .map((segment) => {
      if (typeof segment === "string") return segment;
      if (path && linksWithinPage(segment.target, path)) return segment.text;

      return markdownLink(segment.text, copyLinkHref(segment.target));
    })
    .join("");
