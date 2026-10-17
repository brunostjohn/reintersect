import type { MomentReaction } from "./useTrayMomentReactions";
import type { VideoMarkerCluster } from "./videoMarkers";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { Array, Option } from "effect";
import { markerRows } from "./videoMarkers";

const MAX_SUMMARY_PEOPLE = 2;
const MAX_ROW_AVATARS = 3;

export interface MomentPeriod {
  readonly startMs: number;
  readonly endMs: number;
  readonly timeMs: number;
  readonly last: boolean;
}

export const momentPeriod = (cluster: VideoMarkerCluster<MomentReaction>, durationMs: number) => ({
  startMs: cluster.startMs,
  endMs: cluster.endMs,
  timeMs: cluster.timeMs,
  last: cluster.endMs >= durationMs,
});

export const periodItems = (markers: ReadonlyArray<MomentReaction>, period: MomentPeriod) =>
  Array.filter(
    markers,
    (marker) =>
      marker.timeMs >= period.startMs &&
      (period.last ? marker.timeMs <= period.endMs : marker.timeMs < period.endMs),
  );

export const periodLabel = (items: ReadonlyArray<MomentReaction>, period: MomentPeriod) =>
  items.length === 1
    ? formatVideoTimestamp(period.timeMs)
    : m.video_reaction_markers_period({
        start: formatVideoTimestamp(period.startMs),
        end: formatVideoTimestamp(period.endMs),
      });

export const describePeople = (items: ReadonlyArray<MomentReaction>, limit: number) => {
  const names = Array.dedupe(Array.filterMap(items, (item) => Option.fromNullable(item.actorName)));
  const [first = "", second] = names;

  if (names.length > limit) {
    return m.video_reaction_markers_people_overflow({
      names: Array.take(names, limit).join(", "),
      count: names.length - limit,
    });
  }

  return names.length === 2 && second !== undefined
    ? m.video_reaction_markers_people_pair({ first, second })
    : names.join(", ");
};

export const panelRows = (items: ReadonlyArray<MomentReaction>, period: MomentPeriod) =>
  Array.map(markerRows(items), (row) => {
    const timeMs = row.own?.timeMs ?? period.timeMs;
    const labelOptions = {
      emoji: row.emoji,
      time: formatVideoTimestamp(timeMs),
      count: row.items.length,
    };

    return {
      ...row,
      timeMs,
      avatars: Array.take(
        Array.dedupeWith(row.items, (left, right) => left.memberId === right.memberId),
        MAX_ROW_AVATARS,
      ),
      summary: describePeople(row.items, MAX_SUMMARY_PEOPLE),
      label: row.own
        ? m.video_reaction_markers_remove_label(labelOptions)
        : m.video_reaction_markers_add_label(labelOptions),
    };
  });
