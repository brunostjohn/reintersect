import type { SweepFeedOptions, SweepFeedResult } from "./types.ts";
import { Effect, Option } from "effect";
import { commitStoryUnits } from "./commit.ts";
import { nextFeedCursor, saveSweepCursor } from "./cursors.ts";

export const STORY_SWEEP_PAGE_SIZE = 200;

export const STORY_SWEEP_MAX_PAGES = 5;

export const sweepFeed = Effect.fn("stories.sweep.feed")(function* <E, R>({
  organizationId,
  feed,
  after,
  horizonMs,
  load,
}: SweepFeedOptions<E, R>) {
  const swept = yield* Effect.iterate(
    { after, pages: 0, changed: 0, stop: false },
    {
      while: ({ pages, stop }) => !stop && pages < STORY_SWEEP_MAX_PAGES,
      body: (state) =>
        Effect.gen(function* () {
          const page = yield* load({
            organizationId,
            after: state.after,
            limit: STORY_SWEEP_PAGE_SIZE,
          });
          const changed = yield* commitStoryUnits({ organizationId, units: page.units });
          const next = nextFeedCursor({ after: state.after, page, horizonMs });

          yield* saveSweepCursor({ organizationId, feed, cursor: next.cursor });

          return {
            after: Option.some(next.cursor),
            pages: state.pages + 1,
            changed: state.changed + changed,
            stop: next.stop,
          };
        }),
    },
  );

  yield* Effect.annotateCurrentSpan({
    "stories.sweep.feed": feed,
    "stories.sweep.pages": swept.pages,
    "stories.sweep.changed": swept.changed,
  });

  return {
    feed,
    pages: swept.pages,
    changed: swept.changed,
    more: !swept.stop,
  } satisfies SweepFeedResult;
});
