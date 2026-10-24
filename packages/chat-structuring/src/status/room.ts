import type { ActedMessage, RoomAsk } from "./types.ts";
import { Array, Option } from "effect";
import { hasRoomCue, isGroupQuestion } from "#acts/index";
import { modelText } from "#contract/index";
import { ASK_ACTS, hasAnyAct, isPersonAuthored } from "./acted.ts";

const heardFromRoom = (acted: ReadonlyArray<ActedMessage>, index: number, ask: ActedMessage) => {
  const fromOthers = (authorId: string) => authorId !== ask.message.authorId;
  const answers = (entry: ActedMessage) => Array.contains(entry.acts, "answer");
  const asksAnew = (entry: ActedMessage) => hasAnyAct(entry, ASK_ACTS) && !answers(entry);
  const repliesToAsk = ({ message }: ActedMessage) =>
    message.replyToId === ask.message.id || message.threadRootId === ask.message.id;
  const byAsker = (messageId: string) =>
    Array.some(acted, ({ message }) => message.id === messageId && !fromOthers(message.authorId));
  const elsewhere = (messageId: string | undefined) =>
    messageId !== undefined && !byAsker(messageId);
  const repliesElsewhere = ({ message }: ActedMessage) =>
    elsewhere(message.replyToId) || elsewhere(message.threadRootId);
  const others = Array.filter(
    Array.drop(acted, index + 1),
    ({ message }) => fromOthers(message.authorId) && message.authorKind !== "app",
  );

  return (
    Array.some(ask.message.reactions, ({ actorIds }) => Array.some(actorIds, fromOthers)) ||
    Array.some(others, repliesToAsk) ||
    Array.some(
      Array.takeWhile(others, (entry) => !asksAnew(entry)),
      answers,
    ) ||
    Option.exists(
      Array.head(others),
      (entry) => !(repliesElsewhere(entry) || Array.contains(entry.acts, "question")),
    )
  );
};

export const roomAsks = (acted: ReadonlyArray<ActedMessage>) =>
  Array.filterMap(acted, (entry, index) => {
    const text = modelText(entry.message);

    return Option.liftPredicate(
      {
        messageId: entry.message.id,
        askedBy: entry.message.authorId,
        cued: hasRoomCue(text),
      } satisfies RoomAsk,
      () =>
        isPersonAuthored(entry.message) &&
        hasAnyAct(entry, ASK_ACTS) &&
        entry.addressedTo.length === 0 &&
        !isGroupQuestion(text) &&
        !heardFromRoom(acted, index, entry),
    );
  });

export const cuedRoomAskIds = (asks: ReadonlyArray<RoomAsk>) =>
  Array.filterMap(asks, ({ messageId, cued }) => Option.liftPredicate(messageId, () => cued));
