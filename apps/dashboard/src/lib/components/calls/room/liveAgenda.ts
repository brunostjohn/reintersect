import type { CallAgenda, CallAgendaItem } from "$lib/components/calls/types";
import { Array, Option } from "effect";

const isCovered = (item: CallAgendaItem) => item.coveredAt !== null;

const keepTicks = (current: CallAgenda, incoming: CallAgenda): CallAgenda => {
  const ticked = Array.filter(current.items, isCovered);

  return {
    ...incoming,
    items: Array.map(incoming.items, (item) =>
      isCovered(item)
        ? item
        : Option.getOrElse(
            Array.findFirst(ticked, ({ id }) => id === item.id),
            () => item,
          ),
    ),
  };
};

export const newerAgenda = (current: CallAgenda | null, incoming: CallAgenda | null) => {
  if (incoming === null) return current;
  if (current === null || incoming.builtAt > current.builtAt) return incoming;
  if (incoming.builtAt < current.builtAt) return current;

  return keepTicks(current, incoming);
};
