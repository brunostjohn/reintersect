import {
  GREETING,
  isEmojiOnly,
  LAUGHTER,
  normalizedText,
  THANKS,
  wordsOf,
} from "@reintersect/chat-structuring/acts";
import { SMALLTALK } from "@reintersect/chat-structuring/contract";
import { Array, Either, Option, Order, pipe, Schema, String } from "effect";
import {
  allCaptures,
  captures,
  FAKE_CONFIDENCE,
  FAKE_UNSURE_CONFIDENCE,
  type FakeAnswer,
  linesWith,
  matchWords,
  sharedWords,
  textAfter,
  textBefore,
  UNSURE_MARKER,
  workingTitle,
} from "./modelText";

const CONVERSATIONS_MARKER = "## Conversations\n";

const CHAT_MARKER = "\n\n## Chat\n";

const PLACE_MARKER = "\n\n## Place these messages\n";

const CARD_LINE = /^\[(?<alias>C\d+)\] (?<title>.*)$/gm;

const CHAT_LINE =
  /^(?<alias>[ML]\d+) \d{4}-\d{2}-\d{2} \d{2}:\d{2} (?<head>.+?) \[(?<label>[^\]]*)\]: (?<text>.*)$/;

const REPLY_PARENT = /\(replying to (?<parent>[ML]\d+)/;

const MESSAGE_ALIAS = /^[ML]\d+$/;

const REACTIONS_SUFFIX = / \(reactions: [^)]*\)$/;

const UNSURE_LABEL_SUFFIX = ", unsure";

const SMALL_TALK_MAX_WORDS = 4;

const Card = Schema.Struct({ alias: Schema.String, title: Schema.String });

const ChatLine = Schema.Struct({
  alias: Schema.String,
  head: Schema.String,
  label: Schema.String,
  text: Schema.String,
});

type ChatLine = typeof ChatLine.Type;

interface Topic {
  readonly conversation: string;
  readonly words: ReadonlyArray<string>;
}

interface Placement {
  readonly message: string;
  readonly conversation: string;
  readonly confidence: number;
  readonly promise: "none" | "commitment";
  readonly promiseConfidence: number;
}

interface Opened {
  readonly key: string;
  readonly titleHint: string;
}

interface Filing {
  readonly assignments: ReadonlyArray<Placement>;
  readonly newConversations: ReadonlyArray<Opened>;
}

const NOTHING_FILED: Filing = { assignments: [], newConversations: [] };

const chatLines = linesWith(captures(CHAT_LINE, ChatLine));

const spoken = ({ text }: ChatLine) => text.replace(REACTIONS_SUFFIX, "");

const isSmallTalk = (text: string) => {
  const normalized = normalizedText(text);
  const opensChatty =
    GREETING.test(normalized) || THANKS.test(normalized) || LAUGHTER.test(normalized);

  return isEmojiOnly(text) || (opensChatty && wordsOf(text).length <= SMALL_TALK_MAX_WORDS);
};

const keptConversation = (label: string, topics: ReadonlyArray<Topic>) => {
  const filed = label.endsWith(UNSURE_LABEL_SUFFIX)
    ? label.slice(0, -UNSURE_LABEL_SUFFIX.length)
    : label;

  return Option.liftPredicate(
    filed,
    (conversation) =>
      conversation === SMALLTALK ||
      Array.some(topics, (topic) => topic.conversation === conversation),
  );
};

const byMostShared = Order.reverse(
  Order.mapInput(Order.number, ({ shared }: { readonly shared: number }) => shared),
);

const closestTopic = (text: string, topics: ReadonlyArray<Topic>) => {
  const words = matchWords(text);

  return pipe(
    Array.map(topics, ({ conversation, words: topicWords }) => ({
      conversation,
      shared: sharedWords(words, topicWords),
    })),
    Array.filter(({ shared }) => shared > 0),
    Array.sort(byMostShared),
    Array.head,
    Option.map(({ conversation }) => conversation),
  );
};

interface FileOptions {
  readonly filing: Filing;
  readonly line: ChatLine;
  readonly lines: ReadonlyArray<ChatLine>;
  readonly cards: ReadonlyArray<Topic>;
}

const parentConversation = ({ filing, line, lines, cards }: FileOptions) =>
  pipe(
    captures(REPLY_PARENT, Schema.Struct({ parent: Schema.String }))(line.head),
    Option.flatMap(({ parent }) =>
      Option.orElse(
        Option.map(
          Array.findFirst(filing.assignments, ({ message }) => message === parent),
          ({ conversation }) => conversation,
        ),
        () =>
          Option.flatMap(
            Array.findFirst(lines, ({ alias }) => alias === parent),
            ({ label }) => keptConversation(label, cards),
          ),
      ),
    ),
    Option.filter((conversation) => conversation !== SMALLTALK),
  );

const file = (options: FileOptions) => {
  const { filing, line, cards } = options;
  const text = spoken(line);
  const opened = Array.map(filing.newConversations, ({ key, titleHint }) => ({
    conversation: key,
    words: matchWords(titleHint),
  }));
  const kept = keptConversation(line.label, cards);
  const existing = pipe(
    kept,
    Option.orElse(() => Option.liftPredicate(SMALLTALK, () => isSmallTalk(text))),
    Option.orElse(() => parentConversation(options)),
    Option.orElse(() => closestTopic(text, [...cards, ...opened])),
  );
  const confidence =
    Option.isNone(kept) && text.includes(UNSURE_MARKER) ? FAKE_UNSURE_CONFIDENCE : FAKE_CONFIDENCE;
  const nextKey = `N${filing.newConversations.length + 1}`;
  const placement: Placement = {
    message: line.alias,
    conversation: Option.getOrElse(existing, () => nextKey),
    confidence,
    promise: "none",
    promiseConfidence: FAKE_CONFIDENCE,
  };

  return {
    assignments: Array.append(filing.assignments, placement),
    newConversations: Option.match(existing, {
      onSome: () => filing.newConversations,
      onNone: () =>
        Array.append(filing.newConversations, { key: nextKey, titleHint: workingTitle(text) }),
    }),
  };
};

export const assignAnswer = (prompt: string): FakeAnswer => {
  const chat = Option.map(textAfter(prompt, CHAT_MARKER), (block) =>
    chatLines(textBefore(block, PLACE_MARKER)),
  );
  const targets = pipe(
    textAfter(prompt, PLACE_MARKER),
    Option.map((block) =>
      Array.filter(Array.headNonEmpty(String.split(block, "\n")).split(", "), (alias) =>
        MESSAGE_ALIAS.test(alias),
      ),
    ),
    Option.filter(Array.isNonEmptyArray),
  );
  const cards = pipe(
    textAfter(prompt, CONVERSATIONS_MARKER),
    Option.map((block) => allCaptures(CARD_LINE, Card)(textBefore(block, CHAT_MARKER))),
    Option.getOrElse(Array.empty<typeof Card.Type>),
    Array.map(({ alias, title }): Topic => ({ conversation: alias, words: matchWords(title) })),
  );

  return pipe(
    Option.all({ lines: chat, aliases: targets }),
    Either.fromOption(() => 'no "## Chat" lines or no aliases under "## Place these messages"'),
    Either.flatMap(({ lines, aliases }) =>
      Either.map(
        Either.all(
          Array.map(aliases, (alias) =>
            Either.fromOption(
              Array.findFirst(lines, (line) => line.alias === alias),
              () => `${alias} is in the list to place but not in the chat`,
            ),
          ),
        ),
        (targetLines) =>
          Array.reduce(targetLines, NOTHING_FILED, (filing, line) =>
            file({ filing, line, lines, cards }),
          ),
      ),
    ),
  );
};
