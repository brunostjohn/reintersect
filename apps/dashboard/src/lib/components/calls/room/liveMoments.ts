import type { CallHeadline, CallMoment } from "$lib/components/calls/types";
import { Array, Order } from "effect";

const byTimeline = Order.mapInput(Order.number, ({ atMs }: CallMoment) => atMs);

export const mergeMoments = (current: readonly CallMoment[], incoming: readonly CallMoment[]) => {
  const unknown = Array.filter(
    Array.dedupeWith(incoming, (left, right) => left.id === right.id),
    (moment) => !Array.some(current, ({ id }) => id === moment.id),
  );

  return unknown.length === 0 ? current : Array.sort(Array.appendAll(current, unknown), byTimeline);
};

export const newerHeadline = (current: CallHeadline | null, incoming: CallHeadline | null) =>
  incoming !== null && (current === null || incoming.atMs >= current.atMs) ? incoming : current;
