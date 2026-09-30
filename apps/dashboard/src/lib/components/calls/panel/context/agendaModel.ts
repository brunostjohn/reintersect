import type { CallAgenda, CallAgendaItem, CallAgendaItemKind } from "$lib/components/calls/types";
import type { CallContextClickKind } from "./types";
import { Array, Match, Order } from "effect";

export const TICK_BLOOM_MS = 1200;

export const AGENDA_COVERED_HEADING_KEY = "agenda-covered-heading";

export interface AgendaSections {
  readonly open: readonly CallAgendaItem[];
  readonly covered: readonly CallAgendaItem[];
  readonly cleared: boolean;
  readonly hasCovered: boolean;
}

const isCovered = (item: CallAgendaItem) => item.coveredAt !== null;

const newestCoveredFirst = Order.reverse(
  Order.mapInput(Order.number, (item: CallAgendaItem) => item.coveredAt ?? 0),
);

export const hasAgenda = (agenda: CallAgenda | null) => agenda !== null && agenda.items.length > 0;

export const openAgendaIds = (agenda: CallAgenda | null) =>
  Array.map(
    Array.filter(agenda?.items ?? [], (item) => !isCovered(item)),
    ({ id }) => id,
  );

export const stillOpenCount = (agenda: CallAgenda | null) => openAgendaIds(agenda).length;

export interface TickingOptions {
  readonly agenda: CallAgenda | null;
  readonly seenOpen: ReadonlySet<string>;
  readonly settled: ReadonlySet<string>;
}

export const tickingIds = ({ agenda, seenOpen, settled }: TickingOptions) =>
  new Set(
    Array.map(
      Array.filter(
        agenda?.items ?? [],
        (item) => isCovered(item) && seenOpen.has(item.id) && !settled.has(item.id),
      ),
      ({ id }) => id,
    ),
  );

export const agendaSections = (
  agenda: CallAgenda | null,
  ticking: ReadonlySet<string>,
): AgendaSections => {
  const [settled, open] = Array.partition(
    agenda?.items ?? [],
    (item) => !isCovered(item) || ticking.has(item.id),
  );

  return {
    open,
    covered: Array.sort(settled, newestCoveredFirst),
    cleared: open.length === 0 && settled.length > 0,
    hasCovered: Array.some(agenda?.items ?? [], isCovered),
  };
};

export const agendaRowOrder = ({ open, covered }: AgendaSections) => [
  ...Array.map(open, ({ id }) => id),
  AGENDA_COVERED_HEADING_KEY,
  ...Array.map(covered, ({ id }) => id),
];

export const newlyCovered = (previous: CallAgenda | null, current: CallAgenda | null) => {
  const wasOpen = new Set(openAgendaIds(previous));

  return Array.map(
    Array.filter(current?.items ?? [], (item) => isCovered(item) && wasOpen.has(item.id)),
    ({ id }) => id,
  );
};

export const agendaClickKind = (kind: CallAgendaItemKind) =>
  Match.value(kind).pipe(
    Match.when("question", (): CallContextClickKind => "agenda_question"),
    Match.when("promise", (): CallContextClickKind => "agenda_promise"),
    Match.when("point", (): CallContextClickKind => "agenda_point"),
    Match.exhaustive,
  );
