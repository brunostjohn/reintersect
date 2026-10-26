import type { SlackInlineElement, SlackRichTextElement, SlackRichTextList } from "./types.ts";
import { Array, Match, Option } from "effect";
import { standardEmojiCharacter } from "#isomorphic/index.ts";
import { escapeMrkdwn } from "./mrkdwn.ts";

const LIST_INDENT = "  ";

interface FallbackFormat {
  readonly text: (text: string) => string;
  readonly user: (userId: string) => string;
  readonly usergroup: (usergroupId: string) => string;
}

const PLAIN_TEXT: FallbackFormat = {
  text: (text) => text,
  user: (userId) => `@${userId}`,
  usergroup: (usergroupId) => `@${usergroupId}`,
};

const MRKDWN: FallbackFormat = {
  text: escapeMrkdwn,
  user: (userId) => `<@${userId}>`,
  usergroup: (usergroupId) => `<!subteam^${usergroupId}>`,
};

const inlineText = (format: FallbackFormat) => (element: SlackInlineElement) =>
  Match.value(element).pipe(
    Match.discriminatorsExhaustive("type")({
      text: ({ text }) => format.text(text),
      link: ({ text, url }) => format.text(text || url),
      emoji: ({ name }) =>
        format.text(Option.getOrElse(standardEmojiCharacter(name), () => `:${name}:`)),
      user: ({ user_id }) => format.user(user_id),
      usergroup: ({ usergroup_id }) => format.usergroup(usergroup_id),
    }),
  );

const inlinesText = (format: FallbackFormat, elements: ReadonlyArray<SlackInlineElement>) =>
  Array.join(Array.map(elements, inlineText(format)), "");

const listText = (format: FallbackFormat, list: SlackRichTextList) =>
  Array.join(
    Array.map(list.elements, (section, index) => {
      const bullet = list.style === "ordered" ? `${(list.offset ?? 0) + index + 1}.` : "•";

      return `${LIST_INDENT.repeat(list.indent)}${bullet} ${inlinesText(format, section.elements)}`;
    }),
    "\n",
  );

const elementText = (format: FallbackFormat) => (element: SlackRichTextElement) =>
  Match.value(element).pipe(
    Match.discriminatorsExhaustive("type")({
      rich_text_section: ({ elements }) => inlinesText(format, elements),
      rich_text_list: (list) => listText(format, list),
      rich_text_quote: ({ elements }) =>
        Array.join(
          Array.map(
            inlinesText(format, elements).split("\n"),
            (line) => `${format.text(">")} ${line}`,
          ),
          "\n",
        ),
      rich_text_preformatted: ({ elements }) => inlinesText(format, elements),
    }),
  );

export const elementsPlainText = (elements: ReadonlyArray<SlackRichTextElement>) =>
  Array.join(Array.map(elements, elementText(PLAIN_TEXT)), "\n");

export const elementsMrkdwn = (elements: ReadonlyArray<SlackRichTextElement>) =>
  Array.join(Array.map(elements, elementText(MRKDWN)), "\n");
