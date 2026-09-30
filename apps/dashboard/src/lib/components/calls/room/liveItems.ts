import type { CallLiveItem, CallReassignTarget, CallTopics } from "$lib/components/calls/types";
import { Array, Option, Order } from "effect";
import { parseCallIdentity } from "./participantView";

const byTimeline = Order.combine(
  Order.mapInput(Order.number, ({ atMs }: CallLiveItem) => atMs),
  Order.mapInput(Order.string, ({ id }: CallLiveItem) => id),
);

export const itemFor = (items: readonly CallLiveItem[], itemId: string) =>
  Option.getOrNull(Array.findFirst(items, ({ id }) => id === itemId));

export const upsertItem = (items: readonly CallLiveItem[], item: CallLiveItem) =>
  Array.sort(
    Array.append(
      Array.filter(items, ({ id }) => id !== item.id),
      item,
    ),
    byTimeline,
  );

export const mergeLoadedItems = (
  current: readonly CallLiveItem[],
  loaded: readonly CallLiveItem[],
) => {
  const unknown = Array.filter(
    Array.dedupeWith(loaded, (left, right) => left.id === right.id),
    (item) => itemFor(current, item.id) === null,
  );

  return unknown.length === 0 ? current : Array.sort(Array.appendAll(current, unknown), byTimeline);
};

export const newerTopics = (current: CallTopics | null, incoming: CallTopics | null) =>
  incoming !== null && (current === null || incoming.revision > current.revision)
    ? incoming
    : current;

export const dismissedItem = (item: CallLiveItem): CallLiveItem => ({
  ...item,
  status: "dismissed",
});

export const reassignedItem = (item: CallLiveItem, owner: CallReassignTarget): CallLiveItem => {
  const parsed = parseCallIdentity(owner.identity);

  return {
    ...item,
    ownerIdentity: owner.identity,
    ownerName: owner.name,
    ownerMemberId: parsed.kind === "member" ? parsed.id : null,
    ownerParticipantId: parsed.kind === "guest" ? parsed.id : null,
  };
};
