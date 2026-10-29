import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Array, Option, pipe } from "effect";
import { CIRCLE_AGENT_REACTOR_LABEL } from "#circleAgent/threadReactions";
import { collectShortcodes, renderCustomEmojiLegend } from "#emoji/customEmojiLegend";
import { CUSTOM_EMOJI_TEXTS_LEGEND_HEADING } from "#emoji/legendForTexts";
import { countEmoji } from "#voice/check";

export const ROOM_EMOJI_CAP = 2;

export const EVAL_ASKER_ID = "member-eval";

export const EVAL_TIME_ZONE = "Europe/Dublin";

export const EVAL_NOW = Date.parse("2026-09-21T10:00:00.000Z");

export const EVAL_APP_ORIGIN = "https://app.reintersect.com";

export const requestTextOf = ({ message }: Pick<CircleAgentEvalInput, "message">) => message ?? "";

export const roomTexts = (input: CircleAgentEvalInput) => [
  input.brief,
  ...Array.map(input.thread?.replies ?? [], ({ text }) => text),
  ...Option.toArray(Option.fromNullable(input.message)),
];

export const roomReactions = (input: CircleAgentEvalInput) =>
  Array.flatMap(input.thread?.replies ?? [], ({ reactions }) =>
    Array.map(reactions, ({ emoji }) => emoji),
  );

export const reactedByPeople = (names: ReadonlyArray<string>) =>
  Array.some(names, (name) => name !== CIRCLE_AGENT_REACTOR_LABEL);

const peopleSignals = (input: CircleAgentEvalInput) => {
  const replies = input.thread?.replies ?? [];

  return [
    input.brief,
    ...Array.filterMap(replies, ({ kind, text }) =>
      Option.liftPredicate(text, () => kind !== "agent"),
    ),
    ...Option.toArray(Option.fromNullable(input.message)),
    ...Array.flatMap(replies, ({ reactions }) =>
      Array.filterMap(reactions, ({ emoji, names }) =>
        Option.liftPredicate(emoji, () => reactedByPeople(names)),
      ),
    ),
  ];
};

export const roomUsesEmoji = (input: CircleAgentEvalInput) =>
  Array.some(peopleSignals(input), (text) => countEmoji(text) > 0);

export const emojiCapFor = (input: CircleAgentEvalInput) =>
  roomUsesEmoji(input) ? ROOM_EMOJI_CAP : 0;

export const customEmojiId = (name: string) => `emoji-${name}`;

export const usableCustomEmoji = (input: CircleAgentEvalInput) =>
  Array.map(input.customEmoji, ({ name, aliases, meaning }) => ({
    id: customEmojiId(name),
    name,
    aliases,
    meaning,
  }));

export const customEmojiNamed = (input: CircleAgentEvalInput, name: string) =>
  Array.findFirst(
    input.customEmoji,
    (emoji) => emoji.name === name || Array.contains(emoji.aliases, name),
  );

export const emojiLegendFor = (input: CircleAgentEvalInput) =>
  renderCustomEmojiLegend(
    Array.filterMap(collectShortcodes([...roomTexts(input), ...roomReactions(input)]), (name) =>
      Option.map(customEmojiNamed(input, name), (emoji) => ({
        name,
        meaning: emoji.meaning,
        removed: false,
        ...(emoji.name === name ? {} : { aliasOf: emoji.name }),
      })),
    ),
    { heading: CUSTOM_EMOJI_TEXTS_LEGEND_HEADING },
  );

export const askerIdOf = (input: CircleAgentEvalInput) =>
  Option.map(Option.fromNullable(input.member), (member) =>
    pipe(
      Array.findFirst(input.roster, ({ name }) => name === member),
      Option.map(({ id }) => id),
      Option.getOrElse(() => EVAL_ASKER_ID),
    ),
  );
