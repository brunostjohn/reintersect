import type { AppLogPlacedRow } from "./types";
import { Array, Option, pipe } from "effect";
import { sameLocalDay } from "@/components/chat/model/chatGrouping";

const MINUTE_MS = 60_000;

const RUN_GAP_MS = 5 * MINUTE_MS;

interface PlacementOptions {
  readonly row: AppLogPlacedRow;
  readonly previous: AppLogPlacedRow | undefined;
}

const startsLogDay = ({ row, previous }: PlacementOptions) =>
  previous === undefined || !sameLocalDay(previous.createdAt, row.createdAt);

const startsLogRun = ({ row, previous }: PlacementOptions) =>
  previous === undefined ||
  previous.appStreamId !== row.appStreamId ||
  !sameLocalDay(previous.createdAt, row.createdAt) ||
  Math.abs(previous.createdAt - row.createdAt) > RUN_GAP_MS;

const showsLogTopic = ({ row, previous }: PlacementOptions) =>
  startsLogRun({ row, previous }) || previous?.postId !== row.postId;

interface NewAboveOptions {
  readonly rows: ReadonlyArray<AppLogPlacedRow>;
  readonly watermarks: ReadonlyMap<string, number> | null;
}

export const newAboveKey = ({ rows, watermarks }: NewAboveOptions) =>
  pipe(
    Option.fromNullable(watermarks),
    Option.flatMap((after) =>
      Array.findLastIndex(rows, ({ appStreamId, createdAt }) =>
        Option.exists(Option.fromNullable(after.get(appStreamId)), (seen) => createdAt > seen),
      ),
    ),
    Option.flatMap((lastNew) => Array.get(rows, lastNew + 1)),
    Option.map(({ id }) => id),
    Option.getOrNull,
  );

export const newestCreatedAt = (rows: ReadonlyArray<AppLogPlacedRow>) =>
  Array.match(rows, {
    onEmpty: () => null,
    onNonEmpty: (loaded) => Math.max(...Array.map(loaded, ({ createdAt }) => createdAt)),
  });

export interface AppLogPlacement {
  readonly day: boolean;
  readonly newAbove: boolean;
  readonly runStart: boolean;
  readonly showTopic: boolean;
}

export interface AppLogPlacedItem<Row extends AppLogPlacedRow> extends AppLogPlacement {
  readonly key: string;
  readonly row: Row;
}

interface PlacedItemsOptions<Row extends AppLogPlacedRow> {
  readonly rows: ReadonlyArray<Row>;
  readonly newAbove: string | null;
}

export const appLogPlacedItems = <Row extends AppLogPlacedRow>({
  rows,
  newAbove,
}: PlacedItemsOptions<Row>) =>
  Array.map(rows, (row, index): AppLogPlacedItem<Row> => {
    const previous = index === 0 ? undefined : rows[index - 1];
    const placed = { row, previous };

    return {
      key: row.id,
      row,
      day: startsLogDay(placed),
      newAbove: row.id === newAbove,
      runStart: startsLogRun(placed),
      showTopic: showsLogTopic(placed),
    };
  });
