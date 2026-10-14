import type { ActedMessage, RoomAsk } from "./types.ts";
import { Array, Option } from "effect";
import { hasRoomCue, isGroupQuestion } from "#acts/index";
import { modelText } from "#contract/index";
import { ASK_ACTS, hasAnyAct } from "./acted.ts";

const heardFromRoom = (acted: ReadonlyArray<ActedMessage>, index: number, ask: ActedMessage) => {
  const fromOthers = (authorId: string) => authorId !== ask.message.authorId;
  const answers = (entry: ActedMessage) => Array.contains(entry.acts, "answer");
  const later = Array.drop(acted, index + 1);
  const beforeNewAsk = Array.takeWhile(
    later,
    (entry) =>
      !(fromOthers(entry.message.authorId) && hasAnyAct(entry, ASK_ACTS) && !answers(entry)),
  );

  return (
    Array.some(ask.message.reactions, ({ actorIds }) => Array.some(actorIds, fromOthers)) ||
    Array.some(
      later,
      ({ message }) => fromOthers(message.authorId) && message.replyToId === ask.message.id,
    ) ||
    Array.some(beforeNewAsk, (entry) => fromOthers(entry.message.authorId) && answers(entry))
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
        hasAnyAct(entry, ASK_ACTS) &&
        entry.addressedTo.length === 0 &&
        !isGroupQuestion(text) &&
        !heardFromRoom(acted, index, entry),
    );
  });

export const cuedRoomAskIds = (asks: ReadonlyArray<RoomAsk>) =>
  Array.filterMap(asks, ({ messageId, cued }) => Option.liftPredicate(messageId, () => cued));
