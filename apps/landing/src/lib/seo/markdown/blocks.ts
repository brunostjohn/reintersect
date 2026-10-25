import type { MarkdownLink, SeoPage } from "$lib/seo";
import { CLOSE_COPY } from "$lib/copy/home";
import { CTA_COPY, FOOTER_COPY } from "$lib/copy/site";
import { SIGN_IN_HREF, TALK_HREF } from "$lib/links";
import {
  ABOUT_PAGE,
  COMPARE_SLACK_PAGE,
  CONTACT_EMAIL,
  INTEGRATIONS_PAGE,
  LINKEDIN_URL,
  POSTAL_ADDRESS,
  segmentMarkdown,
  X_URL,
} from "$lib/seo";

const FOOTER_LINE = "Designed and engineered by Reintersect in San Francisco, California.";

export const PRIMARY_LINK: MarkdownLink = { text: CTA_COPY.primary, href: SIGN_IN_HREF };

export const TALK_LINK: MarkdownLink = { text: CTA_COPY.talk, href: TALK_HREF };

export const BACKERS_BLOCK = segmentMarkdown([{ text: CTA_COPY.backers, target: "about-backers" }]);

export const joinBlocks = (blocks: readonly string[]) => `${blocks.join("\n\n")}\n`;

export const linkList = (links: readonly MarkdownLink[]) =>
  links.map((link) => `- [${link.text}](${link.href})`).join("\n");

export const CLOSE_BLOCKS = [
  `## ${CLOSE_COPY.heading}`,
  CLOSE_COPY.line,
  linkList([PRIMARY_LINK, TALK_LINK]),
];

export const FOOTER_BLOCKS = [
  "---",
  FOOTER_LINE,
  linkList([
    { text: FOOTER_COPY.about, href: ABOUT_PAGE.url },
    { text: FOOTER_COPY.integrations, href: INTEGRATIONS_PAGE.url },
    { text: FOOTER_COPY.compare, href: COMPARE_SLACK_PAGE.url },
    { text: "X", href: X_URL },
    { text: "LinkedIn", href: LINKEDIN_URL },
    { text: CONTACT_EMAIL, href: `mailto:${CONTACT_EMAIL}` },
  ]),
  POSTAL_ADDRESS,
];

export const markdownResponse = (page: SeoPage, body: string) =>
  new Response(body, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      link: `<${page.url}>; rel="canonical"`,
    },
  });
