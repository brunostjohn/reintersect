import { ABOUT_COPY } from "$lib/copy/about";
import { segmentMarkdown } from "$lib/seo";
import { CLOSE_BLOCKS, FOOTER_BLOCKS, joinBlocks } from "./blocks";

export const renderAboutMarkdown = () =>
  joinBlocks([
    `# ${ABOUT_COPY.heading}`,
    ...ABOUT_COPY.mission,
    `## ${ABOUT_COPY.teamHeading}`,
    ...ABOUT_COPY.people.map((person) =>
      [`**${person.name}**`, person.role, person.line].join("\\\n"),
    ),
    `## ${ABOUT_COPY.backersHeading}`,
    ...ABOUT_COPY.backerPeople.map((backer) => [`**${backer.name}**`, backer.line].join("\\\n")),
    ABOUT_COPY.place,
    segmentMarkdown(ABOUT_COPY.contact),
    ...CLOSE_BLOCKS,
    ...FOOTER_BLOCKS,
  ]);
