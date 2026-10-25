import { SITE_META } from "$lib/copy/site";
import { SEO_PAGES, SITE_NAME } from "$lib/seo";
import { joinBlocks, linkList } from "./blocks";

export const renderLlmsTxt = () =>
  joinBlocks([
    `# ${SITE_NAME}`,
    `> ${SITE_META.organizationDescription}`,
    SITE_META.llmsSummary,
    "## Pages",
    SEO_PAGES.map((page) => `- [${page.title}](${page.url}): ${page.description}`).join("\n"),
    "## Pages as Markdown",
    linkList(SEO_PAGES.map((page) => ({ text: page.title, href: page.markdownUrl }))),
  ]);
