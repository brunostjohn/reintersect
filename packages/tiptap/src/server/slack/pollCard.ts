import type { JSONContent } from "@tiptap/core";
import type { SlackCard, SlackRenderContext, SlackRichTextElement } from "./types.ts";
import { Array, Option, pipe, Schema, String } from "effect";
import { PollAttrsSchema } from "#isomorphic/index.ts";
import { boldText } from "./format.ts";
import { textElement } from "./inline.ts";
import { glyphLine, mutedLine, richSection, sectionBlock } from "./kit.ts";
import { clipLine, SLACK_SECTION_MAX_CHARS } from "./limits.ts";
import { escapeMrkdwn } from "./mrkdwn.ts";

const VOTING_NOTE = "Voting happens in Reintersect. Reply in this thread to share your pick.";

const nonEmpty = (value: string) => Option.liftPredicate(String.trim(value), String.isNonEmpty);

const summaryElements = (
  question: string,
  labels: ReadonlyArray<string>,
): ReadonlyArray<SlackRichTextElement> => [
  richSection([textElement(question)]),
  ...Array.match(labels, {
    onEmpty: () => [],
    onNonEmpty: (present) => [
      {
        type: "rich_text_list" as const,
        style: "bullet" as const,
        indent: 0,
        elements: Array.map(present, (label) => richSection([textElement(label)])),
      },
    ],
  }),
];

export const pollCard = (context: SlackRenderContext, node: JSONContent) =>
  pipe(
    Schema.decodeUnknownOption(PollAttrsSchema)(node.attrs),
    Option.flatMap(({ question, options, allowMultiple }) =>
      Option.map(nonEmpty(question), (asked): SlackCard => {
        const labels = Array.filterMap(options, ({ label }) => nonEmpty(label));

        return {
          key: Option.none(),
          blocks: [
            glyphLine({
              context,
              glyph: "poll",
              text: allowMultiple
                ? "Poll · Choose one or more answers"
                : "Poll · Choose one answer",
            }),
            sectionBlock(
              clipLine(
                [boldText(asked), ...Array.map(labels, (label) => `• ${escapeMrkdwn(label)}`)].join(
                  "\n",
                ),
                SLACK_SECTION_MAX_CHARS,
              ),
            ),
            mutedLine(VOTING_NOTE),
          ],
          why: Option.none(),
          collapsed: summaryElements(asked, labels),
          fallback: escapeMrkdwn(`Poll: ${asked}`),
        };
      }),
    ),
  );
