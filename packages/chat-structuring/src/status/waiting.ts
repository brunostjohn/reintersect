import type { ActedMessage, PendingAsk, WaitingEvidence } from "./types.ts";
import { Array, Option } from "effect";
import { ASK_ACTS, asksPerson, followUpPings, hasAnyAct, reactedBy } from "./acted.ts";
import { roomAsks } from "./room.ts";

const respondedSince = (since: ReadonlyArray<ActedMessage>, personId: string) =>
  Array.some(
    since,
    ({ message }, offset) =>
      (offset > 0 && message.authorId === personId) || reactedBy(message, personId),
  );

export const pendingAsks = (acted: ReadonlyArray<ActedMessage>) =>
  Array.filterMap(acted, (entry, index): Option.Option<PendingAsk> => {
    if (!hasAnyAct(entry, ASK_ACTS)) return Option.none();

    const since = Array.drop(acted, index);
    const pending = Array.filter(
      entry.addressedTo,
      (personId) => personId !== entry.message.authorId && !respondedSince(since, personId),
    );

    return Array.match(pending, {
      onEmpty: () => Option.none(),
      onNonEmpty: (people) =>
        Option.some({
          messageId: entry.message.id,
          askedBy: entry.message.authorId,
          addressedTo: people,
        }),
    });
  });

export interface CitedWaitingOptions {
  readonly acted: ReadonlyArray<ActedMessage>;
  readonly waitingOn: ReadonlyArray<string>;
  readonly evidenceMessageIds: ReadonlyArray<string>;
  readonly sinceMs: number;
}

export const citedWaitingSince = ({
  acted,
  waitingOn,
  evidenceMessageIds,
  sinceMs,
}: CitedWaitingOptions) =>
  Array.filterMap(waitingOn, (personId) =>
    Array.match(
      Array.filterMap(acted, (entry, index) =>
        Option.liftPredicate(
          entry.message.id,
          () =>
            Array.contains(evidenceMessageIds, entry.message.id) &&
            Date.parse(entry.message.createdAt) > sinceMs &&
            asksPerson(entry, personId) &&
            !respondedSince(Array.drop(acted, index), personId),
        ),
      ),
      {
        onEmpty: () => Option.none(),
        onNonEmpty: (messageIds) => Option.some<WaitingEvidence>({ personId, messageIds }),
      },
    ),
  );

export const deriveWaitingOn = (acted: ReadonlyArray<ActedMessage>) => {
  const asks = pendingAsks(acted);
  const pings = followUpPings(acted);
  const waitingOn = Array.dedupe(Array.flatMap(asks, ({ addressedTo }) => addressedTo));
  const evidence = Array.filterMap(waitingOn, (personId) => {
    const askIds = Array.filterMap(asks, ({ messageId, addressedTo }) =>
      Array.contains(addressedTo, personId) ? Option.some(messageId) : Option.none(),
    );
    const pingIds = Array.filterMap(pings, ({ askId, pingId, mentions }) =>
      Array.contains(askIds, askId) && Array.contains(mentions, personId)
        ? Option.some(pingId)
        : Option.none(),
    );

    return Array.match([...askIds, ...pingIds], {
      onEmpty: () => Option.none(),
      onNonEmpty: (messageIds) => Option.some<WaitingEvidence>({ personId, messageIds }),
    });
  });

  return { waitingOn, evidence, asks, roomAsks: roomAsks(acted) };
};
