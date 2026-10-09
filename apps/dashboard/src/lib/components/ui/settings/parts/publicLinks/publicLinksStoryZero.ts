import type { StoryZeroView } from "$lib/components/agents/storyZero";
import { Array, Order, Schema } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";

export type StoryRows<Row> = "loading" | "error" | ReadonlyArray<Row>;

const StoryPageArgs = Schema.Struct({
  limit: Schema.Number,
  dir: Schema.Literal("forward", "backward"),
  start: Schema.NullOr(Schema.Struct({ id: Schema.String })),
});

const StoryRowArgs = Schema.Struct({ id: Schema.String });

interface StoryListOptions<Row> {
  readonly rows: StoryRows<Row>;
  readonly newestFirst: Order.Order<Row>;
}

export const storyList = <Row extends { readonly id: string }>({
  rows,
  newestFirst,
}: StoryListOptions<Row>) => {
  const views = new Map<string, StoryZeroView>();
  const ordered = rows === "loading" || rows === "error" ? [] : Array.sort(rows, newestFirst);

  const remember = (key: string, build: () => StoryZeroView) => {
    const cached = views.get(key);

    if (cached !== undefined) return cached;

    const view = build();
    views.set(key, view);

    return view;
  };

  const pageOf = (args: unknown) => {
    const { limit, dir, start } = Schema.decodeUnknownSync(StoryPageArgs)(args);
    const index = start === null ? -1 : ordered.findIndex(({ id }) => id === start.id);

    if (dir === "backward") return ordered.slice(index + 1, index + 1 + limit);

    return Array.reverse(start === null ? ordered : ordered.slice(0, index)).slice(0, limit);
  };

  const page = (args: unknown) =>
    remember(`page:${JSON.stringify(args)}`, () => {
      if (rows === "loading") return { current: [], details: UNKNOWN };
      if (rows === "error") return { current: [], details: ERRORED };

      return { current: pageOf(args), details: COMPLETE };
    });

  const single = (args: unknown) =>
    remember(`single:${JSON.stringify(args)}`, () => {
      if (rows === "loading") return { current: undefined, details: UNKNOWN };
      if (rows === "error") return { current: undefined, details: ERRORED };

      const { id } = Schema.decodeUnknownSync(StoryRowArgs)(args);

      return { current: ordered.find((row) => row.id === id), details: COMPLETE };
    });

  return { page, single };
};

export const newestSnapshotFirst = Order.mapInput(
  Order.reverse(Order.number),
  (row: { readonly snapshotAt: number }) => row.snapshotAt,
);

export const newestShareFirst = Order.mapInput(
  Order.reverse(Order.number),
  (row: { readonly recapSharedAt?: number | null }) => row.recapSharedAt ?? 0,
);
