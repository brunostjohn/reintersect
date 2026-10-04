import type { SlackInlineElement, SlackRichTextElement, SlackRichTextList } from "./types.ts";
import { Array, Match, Option } from "effect";
import { standardEmojiCharacter } from "#isomorphic/index.ts";

const LIST_INDENT = "  ";

const inlinePlainText = (element: SlackInlineElement) =>
  Match.value(element).pipe(
    Match.discriminatorsExhaustive("type")({
      text: ({ text }) => text,
      link: ({ text, url }) => text || url,
      emoji: ({ name }) => Option.getOrElse(standardEmojiCharacter(name), () => `:${name}:`),
    }),
  );

const inlinesPlainText = (elements: ReadonlyArray<SlackInlineElement>) =>
  Array.join(Array.map(elements, inlinePlainText), "");

const listPlainText = (list: SlackRichTextList) =>
  Array.join(
    Array.map(list.elements, (section, index) => {
      const bullet = list.style === "ordered" ? `${(list.offset ?? 0) + index + 1}.` : "•";

      return `${LIST_INDENT.repeat(list.indent)}${bullet} ${inlinesPlainText(section.elements)}`;
    }),
    "\n",
  );

const elementPlainText = (element: SlackRichTextElement) =>
  Match.value(element).pipe(
    Match.discriminatorsExhaustive("type")({
      rich_text_section: ({ elements }) => inlinesPlainText(elements),
      rich_text_list: listPlainText,
      rich_text_quote: ({ elements }) =>
        Array.join(
          Array.map(inlinesPlainText(elements).split("\n"), (line) => `> ${line}`),
          "\n",
        ),
      rich_text_preformatted: ({ elements }) => inlinesPlainText(elements),
    }),
  );

export const elementsPlainText = (elements: ReadonlyArray<SlackRichTextElement>) =>
  Array.join(Array.map(elements, elementPlainText), "\n");
