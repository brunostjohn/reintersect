import type { Act, ChatMessage } from "#contract/index";
import type { MessageEvidence } from "./evidence.ts";
import type { ActedMessage, FollowUpPing } from "./types.ts";
import { Array, Duration, Option, pipe } from "effect";
import { QUESTION_MARK, tagActs, wordsOf } from "#acts/index";
import { modelText } from "#contract/index";

export const ACT_CONTEXT_MESSAGES = 3;

export const ASK_ACTS: ReadonlyArray<Act> = ["question", "request"];

export const FOLLOW_UP_PING_WINDOW = Duration.minutes(2);

export const FOLLOW_UP_PING_MAX_WORDS = 4;

export const AGENT_ACTOR_ID = "reintersect";

export const UNKNOWN_ACTOR_ID = "unknown";

export const QUOTE_MIN_WORDS = 4;

const AGENT_MENTION = /(?<![\w.+-])@reintersect(?![\w-])(?!\.\w)/i;

const contextFor = (
  earlier: ReadonlyArray<ChatMessage>,
  replyTarget: Option.Option<ChatMessage>,
) => {
  const recent = Array.takeRight(earlier, ACT_CONTEXT_MESSAGES);
  const outside = Option.filter(
    replyTarget,
    ({ id }) => !Array.some(recent, (entry) => entry.id === id),
  );

  return [...Option.toArray(outside), ...recent];
};

export const isPersonAuthored = ({ authorKind }: Pick<ChatMessage, "authorKind">) =>
  authorKind === "member" || authorKind === "external";

const namesAgent = (message: ChatMessage) =>
  Array.contains(message.mentions, AGENT_ACTOR_ID) || AGENT_MENTION.test(message.text);

const namedIn = (message: ChatMessage) =>
  pipe(
    [...(namesAgent(message) ? [AGENT_ACTOR_ID] : []), ...message.mentions],
    Array.filter((id) => id !== message.authorId),
    Array.dedupe,
  );

const quotedRun = (words: ReadonlyArray<string>, source: ReadonlyArray<string>) =>
  Array.reduce(source, 0, (longest, _, start) =>
    Math.max(
      longest,
      Array.takeWhile(words, (word, offset) => source[start + offset] === word).length,
    ),
  );

const withoutQuoteOf = (message: ChatMessage, target: ChatMessage) => {
  const words = wordsOf(message.text);
  const quoted = quotedRun(words, wordsOf(target.text));

  return Option.liftPredicate(
    { ...message, text: Array.join(Array.drop(words, quoted), " ") },
    () => quoted >= QUOTE_MIN_WORDS,
  );
};

const actOn = (earlier: ReadonlyArray<ChatMessage>, message: ChatMessage): ActedMessage => {
  const replyTarget = Array.findLast(earlier, ({ id }) => id === message.replyToId);
  const quote = Option.flatMap(replyTarget, (target) =>
    Option.map(withoutQuoteOf(message, target), (own) => ({
      own,
      quotedAuthorId: target.authorId,
    })),
  );
  const { acts, addressedTo } = tagActs({
    message: Option.match(quote, { onNone: () => message, onSome: ({ own }) => own }),
    context: contextFor(earlier, replyTarget),
  });
  const replied = Option.match(quote, {
    onNone: () => addressedTo,
    onSome: ({ quotedAuthorId }) => Array.filter(addressedTo, (id) => id !== quotedAuthorId),
  });

  return {
    message,
    acts,
    addressedTo: Array.match(namedIn(message), {
      onEmpty: () => replied,
      onNonEmpty: (named) => named,
    }),
  };
};

export const hasAnyAct = (entry: Pick<ActedMessage, "acts">, acts: ReadonlyArray<Act>) =>
  Array.some(acts, (act) => Array.contains(entry.acts, act));

const readsAsAsk = (entry: ActedMessage) =>
  hasAnyAct(entry, ASK_ACTS) ||
  (QUESTION_MARK.test(modelText(entry.message)) && !Array.contains(entry.acts, "answer"));

export const waitablePeople = ({
  message,
  addressedTo,
}: Pick<ActedMessage, "message" | "addressedTo">) =>
  Array.filter(
    addressedTo,
    (personId) =>
      personId !== message.authorId &&
      personId !== AGENT_ACTOR_ID &&
      (isPersonAuthored(message) || Array.contains(message.mentions, personId)),
  );

export const asksPerson = (entry: ActedMessage, personId: string) =>
  Array.contains(waitablePeople(entry), personId) &&
  (Array.contains(entry.message.mentions, personId) || readsAsAsk(entry));

const pingOf = (ask: ActedMessage, ping: ActedMessage) => {
  const sinceAskMs = Date.parse(ping.message.createdAt) - Date.parse(ask.message.createdAt);
  const mentions = Array.filter(ping.message.mentions, (id) => id !== ask.message.authorId);
  const pings =
    !hasAnyAct(ping, ASK_ACTS) &&
    wordsOf(modelText(ping.message)).length <= FOLLOW_UP_PING_MAX_WORDS &&
    sinceAskMs <= Duration.toMillis(FOLLOW_UP_PING_WINDOW);

  return pings && Array.isNonEmptyReadonlyArray(mentions)
    ? Option.some<Array.NonEmptyReadonlyArray<string>>(mentions)
    : Option.none<Array.NonEmptyReadonlyArray<string>>();
};

export const followUpPings = (acted: ReadonlyArray<ActedMessage>) =>
  Array.filterMap(acted, (ping, index) =>
    pipe(
      Array.takeWhile(
        Array.reverse(Array.take(acted, index)),
        ({ message }) => message.authorId === ping.message.authorId,
      ),
      Array.findFirst((entry) => hasAnyAct(entry, ASK_ACTS)),
      Option.flatMap((ask) =>
        Option.map(
          pingOf(ask, ping),
          (mentions): FollowUpPing => ({
            askId: ask.message.id,
            pingId: ping.message.id,
            mentions,
          }),
        ),
      ),
    ),
  );

const withFollowUpPings = (acted: ReadonlyArray<ActedMessage>) => {
  const pings = followUpPings(acted);

  return Array.map(acted, (entry): ActedMessage => {
    const pinged = pipe(
      pings,
      Array.filter(({ askId }) => askId === entry.message.id),
      Array.flatMap(({ mentions }) => mentions),
    );

    return Array.isNonEmptyReadonlyArray(pinged)
      ? { ...entry, addressedTo: Array.dedupe([...entry.addressedTo, ...pinged]) }
      : entry;
  });
};

export const actOver = (messages: ReadonlyArray<ChatMessage>) =>
  withFollowUpPings(
    Array.map(messages, (message, index) => actOn(Array.take(messages, index), message)),
  );

export const reactedBy = (message: ChatMessage, personId: string) =>
  Array.some(message.reactions, ({ actorIds }) => Array.contains(actorIds, personId));

export const messageEvidence = (entry: ActedMessage): MessageEvidence => ({
  _tag: "Message",
  atMs: Date.parse(entry.message.createdAt),
  authorId: entry.message.authorId,
  acts: entry.acts,
  addressedTo: waitablePeople(entry),
});
