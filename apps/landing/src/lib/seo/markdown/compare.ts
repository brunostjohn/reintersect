import type { CompareRow, CopySource, CopyText } from "$lib/copy/types";
import {
  COMPARE_ADDONS,
  COMPARE_CONTRAST,
  COMPARE_COPY,
  COMPARE_FACTS,
  COMPARE_ROWS,
  COMPARE_SOURCES,
  COMPARE_SWITCH,
  COMPARE_THREAD,
} from "$lib/copy/compare";
import { BENTO_CONNECT_CARD, BENTO_SLACK_CARD, TESTIMONIAL_COPY } from "$lib/copy/home";
import { SIGN_IN_HREF, TALK_HREF } from "$lib/links";
import { COMPARE_SLACK_PAGE, segmentMarkdown } from "$lib/seo";
import { BACKERS_BLOCK, CLOSE_BLOCKS, FOOTER_BLOCKS, joinBlocks, linkList } from "./blocks";

const SOURCE_MARKERS = new Map(
  COMPARE_SOURCES.map((source, index) => [source.id, `[${index + 1}](${source.href})`]),
);

const withSources = (text: string, ids: readonly string[]) =>
  [text, ...ids.map((id) => SOURCE_MARKERS.get(id))].filter(Boolean).join(" ");

const sourceItem = (source: CopySource, index: number) => {
  const marker = `${index + 1}. `;
  const quote = source.quote ? [`${" ".repeat(marker.length)}> ${source.quote}`] : [];
  return [`${marker}[${source.label}](${source.href})`, ...quote].join("\n");
};

const pageMarkdown = (text: CopyText) => segmentMarkdown(text, COMPARE_SLACK_PAGE.path);

const bullets = (items: readonly CopyText[]) =>
  items.map((item) => `- ${pageMarkdown(item)}`).join("\n");

const tableRow = (cells: readonly string[]) => `| ${cells.join(" | ")} |`;

const table = (columns: readonly string[], rows: readonly CompareRow[]) =>
  [
    tableRow(["", ...columns]),
    tableRow(["---", ...columns.map(() => "---")]),
    ...rows.map((row) =>
      tableRow([
        row.label,
        ...row.cells.map((cell) => withSources(pageMarkdown(cell.text), cell.sources ?? [])),
      ]),
    ),
  ].join("\n");

const { slack, reintersect } = COMPARE_CONTRAST;

const thread = (where: string) =>
  `${where}\n\n${bullets(COMPARE_THREAD.map((message) => `**${message.name}**: ${message.text}`))}`;

const CONTRAST_BLOCKS = [
  `### ${slack.title}`,
  thread(slack.channel),
  slack.narration,
  slack.note,
  `### ${reintersect.title}`,
  thread(reintersect.circle),
  reintersect.narration,
  bullets([
    reintersect.agreed.note,
    reintersect.decision.note,
    reintersect.request.note,
    reintersect.work.note,
    reintersect.answer.note,
  ]),
  reintersect.note,
];

const FACT_BLOCKS = COMPARE_FACTS.flatMap((fact) => [
  `### ${fact.title}`,
  withSources(fact.body, fact.sources),
]);

export const renderCompareSlackMarkdown = () =>
  joinBlocks([
    `# ${COMPARE_COPY.heading}`,
    COMPARE_COPY.intro,
    linkList([
      { text: COMPARE_COPY.primaryCta, href: SIGN_IN_HREF },
      { text: COMPARE_COPY.secondaryCta, href: TALK_HREF },
    ]),
    BACKERS_BLOCK,
    `## ${COMPARE_COPY.contrastHeading}`,
    ...CONTRAST_BLOCKS,
    `## ${COMPARE_COPY.factsHeading}`,
    ...FACT_BLOCKS,
    `## ${COMPARE_COPY.tableHeading}`,
    table(COMPARE_COPY.tableColumns, COMPARE_ROWS),
    `## ${COMPARE_COPY.addonsHeading}`,
    COMPARE_COPY.addonsLine,
    table(COMPARE_COPY.addonsColumns, COMPARE_ADDONS),
    `> ${TESTIMONIAL_COPY.lead} ${TESTIMONIAL_COPY.payoff}`,
    TESTIMONIAL_COPY.attribution,
    `## ${COMPARE_COPY.switchHeading}`,
    `### ${COMPARE_COPY.switchIfHeading}`,
    bullets(COMPARE_SWITCH.switchIf),
    `### ${COMPARE_COPY.stayIfHeading}`,
    bullets(COMPARE_SWITCH.stayIf),
    `### ${COMPARE_COPY.movingHeading}`,
    ...[BENTO_SLACK_CARD, BENTO_CONNECT_CARD].map(
      (card) => `**${card.title}** ${pageMarkdown(card.body)}`,
    ),
    `## ${COMPARE_COPY.sourcesHeading}`,
    COMPARE_SOURCES.map(sourceItem).join("\n"),
    ...CLOSE_BLOCKS,
    ...FOOTER_BLOCKS,
  ]);
