import type { StoryUnitFeedCursor } from "#stories/units/types";
import type { NextFeedCursorOptions, SaveSweepCursorOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, Order, Schema } from "effect";
import { STORY_REPAIR_CURSOR_FEED, STORY_SWEEP_FEED_VERSIONS, STORY_SWEEP_FEEDS } from "./types.ts";

const StoredFeedCursorSchema = Schema.Struct({
  feed: Schema.Literal(...STORY_SWEEP_FEEDS),
  cursor: Schema.Struct({ at: Schema.Number, id: Schema.String, version: Schema.Number }),
});

const byPosition = Order.combine(
  Order.mapInput(Order.number, (cursor: StoryUnitFeedCursor) => cursor.at),
  Order.mapInput(Order.string, (cursor: StoryUnitFeedCursor) => cursor.id),
);

const furthest = Order.max(byPosition);

export const horizonCursor = (horizonMs: number) => ({ at: horizonMs, id: "" });

export const nextFeedCursor = ({ after, page, horizonMs }: NextFeedCursorOptions) =>
  Option.match(
    Option.filter(page.cursor, ({ at }) => !page.done && at <= horizonMs),
    {
      onSome: (cursor) => ({ cursor, stop: false }),
      onNone: () => ({
        cursor: Option.match(after, {
          onNone: () => horizonCursor(horizonMs),
          onSome: (previous) => furthest(previous, horizonCursor(horizonMs)),
        }),
        stop: true,
      }),
    },
  );

export const loadSweepCursors = Effect.fn("stories.sweep.cursors.load")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const rows = yield* db.storyUnitCursor.findMany({
    where: { organizationId },
    select: { feed: true, cursor: true },
  });

  return HashMap.fromIterable(
    Array.filterMap(rows, (row) =>
      Option.flatMap(Schema.decodeUnknownOption(StoredFeedCursorSchema)(row), ({ feed, cursor }) =>
        Option.liftPredicate(
          [feed, { at: cursor.at, id: cursor.id }] as const,
          () => cursor.version === STORY_SWEEP_FEED_VERSIONS[feed],
        ),
      ),
    ),
  );
});

const storedCursor = ({ feed, cursor }: SaveSweepCursorOptions) =>
  feed === STORY_REPAIR_CURSOR_FEED
    ? { at: cursor.at, id: cursor.id }
    : { at: cursor.at, id: cursor.id, version: STORY_SWEEP_FEED_VERSIONS[feed] };

export const saveSweepCursor = Effect.fn("stories.sweep.cursors.save")(function* (
  options: SaveSweepCursorOptions,
) {
  const db = yield* PrismaService;

  const { organizationId, feed } = options;
  const value = storedCursor(options);

  yield* db.storyUnitCursor.upsert({
    where: { organizationId_feed: { organizationId, feed } },
    create: { organizationId, feed, cursor: value },
    update: { cursor: value },
  });
});
