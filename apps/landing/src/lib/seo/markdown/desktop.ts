import { DESKTOP_COPY, DESKTOP_DOWNLOAD_HREF } from "$lib/copy/desktop";
import { SIGN_IN_HREF } from "$lib/links";
import { FOOTER_BLOCKS, joinBlocks, linkList } from "./blocks";

export const renderDesktopMarkdown = () =>
  joinBlocks([
    `# ${DESKTOP_COPY.heading}`,
    DESKTOP_COPY.lead,
    DESKTOP_COPY.markdownPlatform,
    linkList([
      { text: DESKTOP_COPY.download, href: DESKTOP_DOWNLOAD_HREF },
      { text: DESKTOP_COPY.otherLink, href: SIGN_IN_HREF },
    ]),
    ...DESKTOP_COPY.facts.map((fact) => `## ${fact.title}\n\n${fact.body}`),
    ...FOOTER_BLOCKS,
  ]);
