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

const contextFor = (earlier: ReadonlyArray<ChatMessage>, message: ChatMessage) => {
  const recent = Array.takeRight(earlier, ACT_CONTEXT_MESSAGES);
  const replyTarget = Array.findLast(earlier, ({ id }) => id === message.replyToId);
  const outside = Option.filter(
    replyTarget,
    ({ id }) => !Array.some(recent, (entry) => entry.id === id),
  );

  return [...Option.toArray(outside), ...recent];
};

export const hasAnyAct = (entry: Pick<ActedMessage, "acts">, acts: ReadonlyArray<Act>) =>
  Array.some(acts, (act) => Array.contains(entry.acts, act));

const readsAsAsk = (entry: ActedMessage) =>
  hasAnyAct(entry, ASK_ACTS) ||
  (QUESTION_MARK.test(modelText(entry.message)) && !Array.contains(entry.acts, "answer"));

export const asksPerson = (entry: ActedMessage, personId: string) =>
  Array.contains(entry.message.mentions, personId) ||
  (Array.contains(entry.addressedTo, personId) && readsAsAsk(entry));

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
    Array.map(messages, (message, index): ActedMessage => {
      const { acts, addressedTo } = tagActs({
        message,
        context: contextFor(Array.take(messages, index), message),
      });

      return { message, acts, addressedTo };
    }),
  );

export const reactedBy = (message: ChatMessage, personId: string) =>
  Array.some(message.reactions, ({ actorIds }) => Array.contains(actorIds, personId));

export const messageEvidence = ({ message, acts, addressedTo }: ActedMessage): MessageEvidence => ({
  _tag: "Message",
  atMs: Date.parse(message.createdAt),
  authorId: message.authorId,
  acts,
  addressedTo,
});
