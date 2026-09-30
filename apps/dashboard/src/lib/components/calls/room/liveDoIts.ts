import type { CallDoIt } from "$lib/components/calls/types";
import { Array, Option, Order } from "effect";

const byStart = Order.mapInput(Order.number, ({ startedAt }: CallDoIt) => startedAt);

const settledAt = ({ state, finishedAt }: CallDoIt) =>
  state === "running" ? Number.NEGATIVE_INFINITY : (finishedAt ?? 0);

const later = (current: CallDoIt, incoming: CallDoIt) =>
  settledAt(incoming) >= settledAt(current) ? incoming : current;

export const doItFor = (doIts: readonly CallDoIt[], echoId: string) =>
  Option.getOrNull(Array.findFirst(doIts, (doIt) => doIt.echoId === echoId));

export const mergeDoIts = (current: readonly CallDoIt[], incoming: readonly CallDoIt[]) =>
  incoming.length === 0
    ? current
    : Array.sort(
        Array.reduce(incoming, current, (merged, doIt) => {
          const known = doItFor(merged, doIt.echoId);

          return known === null
            ? Array.append(merged, doIt)
            : Array.map(merged, (entry) => (entry === known ? later(known, doIt) : entry));
        }),
        byStart,
      );
