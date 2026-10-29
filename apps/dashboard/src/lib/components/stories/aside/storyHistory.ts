import type { StoryHistoryMomentRow, StoryPhaseChangeRow } from "@reintersect/zero";
import type { StoryHistoryClock, StoryHistoryPlacement } from "./storyHistoryDates";
import type {
  StoryHistoryEntry,
  StoryHistoryItem,
  StoryHistoryItemRow,
  StoryHistoryRow,
} from "./types";
import { STORY_UNGATED_KEY, StoryGateSchema } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { Array, Option, Order, pipe, Schema } from "effect";
import {
  storyHistoryDayPlacement,
  storyHistoryPeriodInstant,
  storyHistoryPeriodPlacement,
} from "./storyHistoryDates";

export const STORY_HISTORY_PREVIEW = 5;

export const STORY_HISTORY_PAGE = 20;

export const storyHistoryMomentsLimit = (shown: number) => shown + 1;

export const getStoryHistoryMomentsQuery = (storyId: string, shown = STORY_HISTORY_PREVIEW) =>
  queries.stories.historyMoments({
    storyId,
    dir: "backward",
    limit: storyHistoryMomentsLimit(shown),
    start: null,
  });

type MomentSource = Pick<
  StoryHistoryMomentRow,
  "id" | "momentKind" | "momentTitle" | "occurredAt" | "gateKind" | "gateKey"
>;

type PhaseSource = Pick<StoryPhaseChangeRow, "id" | "at" | "phase" | "source" | "memberId">;

interface StoryHistoryFeedOptions {
  readonly entries: ReadonlyArray<StoryHistoryEntry>;
  readonly moments: ReadonlyArray<MomentSource>;
  readonly phaseChanges: ReadonlyArray<PhaseSource>;
}

interface StoryHistoryPageOptions {
  readonly items: ReadonlyArray<StoryHistoryItem>;
  readonly shown: number;
}

interface StoryHistoryRowsOptions {
  readonly items: ReadonlyArray<StoryHistoryItem>;
  readonly clock: StoryHistoryClock;
}

const KIND_RANK = { entry: 0, moment: 1, phase: 2 } satisfies Record<
  StoryHistoryItem["kind"],
  number
>;

const NEWEST_FIRST = Order.combineAll([
  Order.mapInput(Order.reverse(Order.number), (item: StoryHistoryItem) => item.at),
  Order.mapInput(Order.number, (item: StoryHistoryItem) => KIND_RANK[item.kind]),
  Order.mapInput(Order.reverse(Order.number), (item: StoryHistoryItem) => item.order),
  Order.mapInput(Order.reverse(Order.string), (item: StoryHistoryItem) => item.key),
]);

const decodeGate = Schema.decodeUnknownOption(StoryGateSchema);

const ownInstant = ({ period }: StoryHistoryEntry) =>
  Option.map(Option.fromNullable(period), storyHistoryPeriodInstant);

const entryItems = (entries: ReadonlyArray<StoryHistoryEntry>) => {
  const firstDated = Array.findFirst(entries, ownInstant);
  const [, items] = Array.mapAccum(entries, firstDated, (last, entry, index) => {
    const at = Option.orElse(ownInstant(entry), () => last);

    return [
      at,
      {
        ...entry,
        kind: "entry",
        key: `entry:${entry.key}`,
        at: Option.getOrElse(at, () => 0),
        order: index,
      } satisfies StoryHistoryItem,
    ] as const;
  });

  return items;
};

const momentItems = (moments: ReadonlyArray<MomentSource>) =>
  Array.filterMap(moments, (moment) =>
    Option.map(
      Option.fromNullable(moment.momentKind),
      (kind) =>
        ({
          kind: "moment",
          key: `moment:${moment.id}`,
          at: moment.occurredAt,
          order: 0,
          moment: kind,
          title: moment.momentTitle?.trim() || null,
          gate:
            moment.gateKind === STORY_UNGATED_KEY
              ? null
              : Option.getOrNull(decodeGate(moment.gateKey)),
        }) satisfies StoryHistoryItem,
    ),
  );

const phaseItems = (changes: ReadonlyArray<PhaseSource>) =>
  Array.map(
    changes,
    (change) =>
      ({
        kind: "phase",
        key: `phase:${change.id}`,
        at: change.at,
        order: 0,
        phase: change.phase,
        memberId: change.source === "person" ? change.memberId : null,
      }) satisfies StoryHistoryItem,
  );

export const storyHistoryFeed = ({ entries, moments, phaseChanges }: StoryHistoryFeedOptions) =>
  Array.sort(
    [...entryItems(entries), ...momentItems(moments), ...phaseItems(phaseChanges)],
    NEWEST_FIRST,
  );

export const nextStoryHistoryShown = (shown: number) =>
  shown < STORY_HISTORY_PAGE ? STORY_HISTORY_PAGE : shown + STORY_HISTORY_PAGE;

export const storyHistoryPage = ({ items, shown }: StoryHistoryPageOptions) => ({
  visible: Array.take(items, shown),
  more: items.length > shown,
});

export const storyHistoryMemberIds = (items: ReadonlyArray<StoryHistoryItem>) =>
  pipe(
    Array.filterMap(items, (item) =>
      item.kind === "phase" ? Option.fromNullable(item.memberId) : Option.none(),
    ),
    Array.dedupe,
    Array.sort(Order.string),
  );

const placementOf = (item: StoryHistoryItem, clock: StoryHistoryClock) =>
  item.kind === "entry"
    ? Option.map(Option.fromNullable(item.period), (period) =>
        storyHistoryPeriodPlacement(period, clock),
      )
    : Option.some<StoryHistoryPlacement>(storyHistoryDayPlacement(item.at, clock));

const sameDay = (left: Option.Option<StoryHistoryPlacement>, right: StoryHistoryPlacement) =>
  Option.exists(left, ({ dayKey }) => dayKey === right.dayKey);

const sameMonth = (left: Option.Option<StoryHistoryPlacement>, right: StoryHistoryPlacement) =>
  Option.exists(left, ({ monthKey }) => monthKey === right.monthKey);

const itemRow = (item: StoryHistoryItem, label: string | null): StoryHistoryItemRow => ({
  type: "item",
  key: item.key,
  item,
  label,
  continues: false,
});

export const storyHistoryRows = ({ items, clock }: StoryHistoryRowsOptions) => {
  const [, placed] = Array.mapAccum(
    items,
    Option.none<StoryHistoryPlacement>(),
    (previous, item) => {
      const placement = Option.orElse(placementOf(item, clock), () => previous);

      return [placement, { item, placement, previous }] as const;
    },
  );
  const spansMonths =
    Array.dedupe(
      Array.filterMap(placed, ({ placement }) => Option.map(placement, ({ monthKey }) => monthKey)),
    ).length > 1;
  const rows = Array.flatMap(placed, ({ item, placement, previous }) =>
    Option.match(placement, {
      onNone: (): ReadonlyArray<StoryHistoryRow> => [itemRow(item, null)],
      onSome: (current): ReadonlyArray<StoryHistoryRow> => [
        ...(spansMonths && !sameMonth(previous, current)
          ? [{ type: "month" as const, key: `month:${item.key}`, label: current.monthLabel }]
          : []),
        itemRow(item, sameDay(previous, current) ? null : current.dayLabel),
      ],
    }),
  );

  return Array.map(rows, (row, index) =>
    row.type === "item"
      ? {
          ...row,
          continues: Option.exists(Array.get(rows, index + 1), (next) => next.type === "item"),
        }
      : row,
  );
};
