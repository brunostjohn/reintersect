import { Array, Number as Num, Option, Order, pipe, Record } from "effect";

export interface VideoMarker {
  readonly id: string;
  readonly emoji: string;
  readonly timeMs: number;
  readonly own: boolean;
}

export interface VideoMarkerRow<M extends VideoMarker> {
  readonly emoji: string;
  readonly items: Array.NonEmptyReadonlyArray<M>;
  readonly own: M | null;
}

export interface VideoMarkerCluster<M extends VideoMarker> {
  readonly key: string;
  readonly leftPct: number;
  readonly timeMs: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly own: boolean;
  readonly items: Array.NonEmptyReadonlyArray<M>;
  readonly rows: ReadonlyArray<VideoMarkerRow<M>>;
  readonly stacked: ReadonlyArray<VideoMarkerRow<M>>;
  readonly overflow: number;
}

interface ClusterMarkersOptions<M extends VideoMarker> {
  readonly markers: ReadonlyArray<M>;
  readonly durationMs: number;
  readonly trackWidthPx: number;
}

const SLOT_PX = 60;
const MIN_BUCKET_MS = 1000;
const SECOND_MS = 1000;
const MAX_STACKED_EMOJIS = 3;
const STACKED_EMOJIS_WITH_OVERFLOW = 2;

const byTimeThenId = Order.combine(
  Order.mapInput(Order.number, (marker: VideoMarker) => marker.timeMs),
  Order.mapInput(Order.string, (marker: VideoMarker) => marker.id),
);

const byCountThenEarliest = Order.combine(
  Order.reverse(
    Order.mapInput(Order.number, (row: VideoMarkerRow<VideoMarker>) => row.items.length),
  ),
  Order.mapInput(
    Order.number,
    (row: VideoMarkerRow<VideoMarker>) => Array.headNonEmpty(row.items).timeMs,
  ),
);

export const markerRows = <M extends VideoMarker>(items: ReadonlyArray<M>) =>
  pipe(
    Array.groupBy(items, (item) => item.emoji),
    Record.toEntries,
    Array.map(
      ([emoji, group]): VideoMarkerRow<M> => ({
        emoji,
        items: group,
        own: Option.getOrNull(Array.findFirst(group, (item) => item.own)),
      }),
    ),
    Array.sort(byCountThenEarliest),
  );

const stackOf = <M extends VideoMarker>(rows: ReadonlyArray<VideoMarkerRow<M>>) =>
  rows.length > MAX_STACKED_EMOJIS
    ? {
        stacked: Array.take(rows, STACKED_EMOJIS_WITH_OVERFLOW),
        overflow: rows.length - STACKED_EMOJIS_WITH_OVERFLOW,
      }
    : { stacked: rows, overflow: 0 };

export const clusterMarkers = <M extends VideoMarker>({
  markers,
  durationMs,
  trackWidthPx,
}: ClusterMarkersOptions<M>) => {
  if (durationMs <= 0 || trackWidthPx <= 0) return [];

  const bucketMs =
    Math.ceil(Math.max(MIN_BUCKET_MS, (durationMs * SLOT_PX) / trackWidthPx) / SECOND_MS) *
    SECOND_MS;
  const pxOf = (timeMs: number) => (timeMs / durationMs) * trackWidthPx;
  const periodCount = Math.max(Math.ceil(durationMs / bucketMs), 1);
  const remainderPx = pxOf(durationMs - (periodCount - 1) * bucketMs);
  const foldsRemainder = periodCount > 1 && remainderPx < SLOT_PX;
  const lastIndex = periodCount - (foldsRemainder ? 2 : 1);
  const halfSlotPx = SLOT_PX / 2;
  const bucketOf = (marker: M) =>
    Num.clamp(Math.floor(marker.timeMs / bucketMs), { minimum: 0, maximum: lastIndex });

  return pipe(
    Array.sort(markers, byTimeThenId),
    Array.groupBy((marker) => String(bucketOf(marker))),
    Record.values,
    Array.map((items): VideoMarkerCluster<M> => {
      const index = bucketOf(Array.headNonEmpty(items));
      const timeMs = Math.round(Num.sumAll(Array.map(items, (item) => item.timeMs)) / items.length);
      const startMs = index * bucketMs;
      const endMs = index === lastIndex ? durationMs : (index + 1) * bucketMs;
      const centrePx = Num.clamp(pxOf(timeMs), {
        minimum: index === 0 ? halfSlotPx : pxOf(startMs) + halfSlotPx,
        maximum: index === lastIndex ? trackWidthPx - halfSlotPx : pxOf(endMs) - halfSlotPx,
      });
      const rows = markerRows(items);

      return {
        key: `period-${index}`,
        leftPct: (centrePx / trackWidthPx) * 100,
        timeMs,
        startMs,
        endMs,
        own: Array.some(items, (item) => item.own),
        items,
        rows,
        ...stackOf(rows),
      };
    }),
    Array.sort(Order.mapInput(Order.number, (cluster: VideoMarkerCluster<M>) => cluster.startMs)),
  );
};
