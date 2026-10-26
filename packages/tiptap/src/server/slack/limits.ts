import type {
  SlackBlock,
  SlackContextElement,
  SlackInlineElement,
  SlackRichTextBlock,
  SlackRichTextElement,
  SlackRichTextSection,
  SlackTableCell,
} from "./types.ts";
import { Array, Match, Number } from "effect";
import { escapeMrkdwn } from "./mrkdwn.ts";

export const SLACK_MAX_BLOCKS = 40;
export const SLACK_MAX_TEXT_CHARS = 12_000;
export const SLACK_FALLBACK_TEXT_CHARS = 4000;
export const SLACK_MAX_CARDS = 4;
export const SLACK_CARD_TITLE_MAX_CHARS = 150;
export const SLACK_CARD_DESCRIPTION_MAX_CHARS = 200;
export const SLACK_SECTION_MAX_CHARS = 3000;

const ELLIPSIS = "…";

interface Clipped<A> {
  readonly items: ReadonlyArray<A>;
  readonly remaining: number;
}

const clipStart = <A>(remaining: number): Clipped<A> => ({ items: [], remaining });

const USER_MENTION_CHARS = 3;

const USERGROUP_MENTION_CHARS = 11;

const inlineLength = (element: SlackInlineElement) =>
  Match.value(element).pipe(
    Match.discriminatorsExhaustive("type")({
      text: ({ text }) => text.length,
      link: ({ text }) => text.length,
      emoji: () => 1,
      user: ({ user_id }) => user_id.length + USER_MENTION_CHARS,
      usergroup: ({ usergroup_id }) => usergroup_id.length + USERGROUP_MENTION_CHARS,
    }),
  );

const inlinesLength = (elements: ReadonlyArray<SlackInlineElement>) =>
  Number.sumAll(Array.map(elements, inlineLength));

const elementLength = (element: SlackRichTextElement) =>
  element.type === "rich_text_list"
    ? Number.sumAll(Array.map(element.elements, (section) => inlinesLength(section.elements)))
    : inlinesLength(element.elements);

const richTextLength = (block: SlackRichTextBlock) =>
  Number.sumAll(Array.map(block.elements, elementLength));

const contextElementLength = (element: SlackContextElement) =>
  element.type === "mrkdwn" ? element.text.length : 0;

const cellLength = (cell: SlackTableCell) =>
  cell.type === "raw_text" ? cell.text.length : richTextLength(cell);

export const blockLength = (block: SlackBlock) =>
  Match.value(block).pipe(
    Match.discriminatorsExhaustive("type")({
      rich_text: richTextLength,
      context: ({ elements }) => Number.sumAll(Array.map(elements, contextElementLength)),
      section: ({ text }) => text.text.length,
      image: () => 0,
      divider: () => 0,
      table: ({ rows }) => Number.sumAll(Array.map(Array.flatten(rows), cellLength)),
    }),
  );

export const blocksLength = (blocks: ReadonlyArray<SlackBlock>) =>
  Number.sumAll(Array.map(blocks, blockLength));

const clipText = (text: string, remaining: number) =>
  text.length <= remaining ? text : `${text.slice(0, Math.max(remaining - 1, 0))}${ELLIPSIS}`;

export const clipLine = (text: string, max: number) => clipText(text.trim(), max);

const clipInlines = (
  elements: ReadonlyArray<SlackInlineElement>,
  budget: number,
): Clipped<SlackInlineElement> =>
  Array.reduce(elements, clipStart<SlackInlineElement>(budget), (acc, element) =>
    Match.value(element).pipe(
      Match.when(
        () => acc.remaining <= 0,
        () => acc,
      ),
      Match.when({ type: "emoji" }, (emoji) => ({
        items: [...acc.items, emoji],
        remaining: acc.remaining - 1,
      })),
      Match.when({ type: "user" }, (user) => ({
        items: [...acc.items, user],
        remaining: acc.remaining - inlineLength(user),
      })),
      Match.when({ type: "usergroup" }, (usergroup) => ({
        items: [...acc.items, usergroup],
        remaining: acc.remaining - inlineLength(usergroup),
      })),
      Match.orElse((textual) => ({
        items: [...acc.items, { ...textual, text: clipText(textual.text, acc.remaining) }],
        remaining: acc.remaining - textual.text.length,
      })),
    ),
  );

const clipSections = (
  sections: ReadonlyArray<SlackRichTextSection>,
  budget: number,
): Clipped<SlackRichTextSection> =>
  Array.reduce(sections, clipStart<SlackRichTextSection>(budget), (acc, section) => {
    const clipped = clipInlines(section.elements, acc.remaining);

    return Array.isNonEmptyReadonlyArray(clipped.items)
      ? {
          items: [...acc.items, { ...section, elements: clipped.items }],
          remaining: clipped.remaining,
        }
      : acc;
  });

const clipElement = (
  element: SlackRichTextElement,
  budget: number,
): Clipped<SlackRichTextElement> => {
  if (element.type === "rich_text_list") {
    const clipped = clipSections(element.elements, budget);

    return {
      items: Array.isNonEmptyReadonlyArray(clipped.items)
        ? [{ ...element, elements: clipped.items }]
        : [],
      remaining: clipped.remaining,
    };
  }

  const clipped = clipInlines(element.elements, budget);

  return {
    items: Array.isNonEmptyReadonlyArray(clipped.items)
      ? [{ ...element, elements: clipped.items }]
      : [],
    remaining: clipped.remaining,
  };
};

export const clipBlock = (block: SlackRichTextBlock, budget: number): SlackRichTextBlock => ({
  ...block,
  elements: Array.reduce(
    block.elements,
    clipStart<SlackRichTextElement>(budget),
    (acc, element) => {
      const clipped = clipElement(element, acc.remaining);

      return { items: [...acc.items, ...clipped.items], remaining: clipped.remaining };
    },
  ).items,
});

const PARTIAL_MRKDWN_TOKEN = /&[a-z]*$|<@?[A-Z0-9]*$/u;

export const clipEscapedMrkdwn = (mrkdwn: string, max: number) =>
  mrkdwn.length <= max
    ? mrkdwn
    : `${mrkdwn.slice(0, max - 1).replace(PARTIAL_MRKDWN_TOKEN, "")}${ELLIPSIS}`;

export const clipMrkdwn = (text: string, max: number) => clipEscapedMrkdwn(escapeMrkdwn(text), max);
