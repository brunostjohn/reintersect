import type { VideoMarker } from "./types.ts";
import { Array, Number as Num, Option, Order, pipe, Record } from "effect";

interface ClusterMarkersOptions {
  markers: ReadonlyArray<VideoMarker>;
  durationMs: number;
  trackWidthPx: number;
  slotPx?: number;
  minBucketMs?: number;
}

export interface VideoMarkerRow {
  emoji: string;
  items: Array.NonEmptyReadonlyArray<VideoMarker>;
  own: VideoMarker | null;
}

export interface VideoMarkerCluster {
  key: string;
  leftPct: number;
  timeMs: number;
  startMs: number;
  endMs: number;
  items: Array.NonEmptyReadonlyArray<VideoMarker>;
  rows: ReadonlyArray<VideoMarkerRow>;
}

const DEFAULT_SLOT_PX = 60;
const DEFAULT_MIN_BUCKET_MS = 1000;
const SECOND_MS = 1000;

const byTimeThenId = Order.combine(
  Order.mapInput(Order.number, (marker: VideoMarker) => marker.timeMs),
  Order.mapInput(Order.string, (marker: VideoMarker) => marker.id),
);

const byCountThenEarliest = Order.combine(
  Order.reverse(Order.mapInput(Order.number, (row: VideoMarkerRow) => row.items.length)),
  Order.mapInput(Order.number, (row: VideoMarkerRow) => Array.headNonEmpty(row.items).timeMs),
);

const byStart = Order.mapInput(Order.number, (cluster: VideoMarkerCluster) => cluster.startMs);

const rowsOf = (items: ReadonlyArray<VideoMarker>) =>
  pipe(
    Array.groupBy(items, (item) => item.emoji),
    Record.toEntries,
    Array.map(
      ([emoji, group]): VideoMarkerRow => ({
        emoji,
        items: group,
        own: Option.getOrNull(Array.findFirst(group, (item) => item.own)),
      }),
    ),
    Array.sort(byCountThenEarliest),
  );

export const clusterMarkers = ({
  markers,
  durationMs,
  trackWidthPx,
  slotPx = DEFAULT_SLOT_PX,
  minBucketMs = DEFAULT_MIN_BUCKET_MS,
}: ClusterMarkersOptions) => {
  if (durationMs <= 0 || trackWidthPx <= 0) return [];

  const bucketMs =
    Math.ceil(Math.max(minBucketMs, (durationMs * slotPx) / trackWidthPx) / SECOND_MS) * SECOND_MS;
  const pxOf = (timeMs: number) => (timeMs / durationMs) * trackWidthPx;
  const periodCount = Math.max(Math.ceil(durationMs / bucketMs), 1);
  const remainderPx = pxOf(durationMs - (periodCount - 1) * bucketMs);
  const foldsRemainder = periodCount > 1 && remainderPx < slotPx;
  const lastIndex = periodCount - (foldsRemainder ? 2 : 1);
  const halfSlotPx = slotPx / 2;
  const bucketOf = (marker: VideoMarker) =>
    Num.clamp(Math.floor(marker.timeMs / bucketMs), { minimum: 0, maximum: lastIndex });

  return pipe(
    Array.sort(markers, byTimeThenId),
    Array.groupBy((marker) => String(bucketOf(marker))),
    Record.values,
    Array.map((items): VideoMarkerCluster => {
      const index = bucketOf(Array.headNonEmpty(items));
      const timeMs = Math.round(Num.sumAll(Array.map(items, (item) => item.timeMs)) / items.length);
      const startMs = index * bucketMs;
      const endMs = index === lastIndex ? durationMs : (index + 1) * bucketMs;
      const centrePx = Num.clamp(pxOf(timeMs), {
        minimum: index === 0 ? halfSlotPx : pxOf(startMs) + halfSlotPx,
        maximum: index === lastIndex ? trackWidthPx - halfSlotPx : pxOf(endMs) - halfSlotPx,
      });

      return {
        key: `period-${index}`,
        leftPct: (centrePx / trackWidthPx) * 100,
        timeMs,
        startMs,
        endMs,
        items,
        rows: rowsOf(items),
      };
    }),
    Array.sort(byStart),
  );
};
