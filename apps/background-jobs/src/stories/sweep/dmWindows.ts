import type { StoryUnitPageOptions } from "#stories/units/types";
import type { DropDmWindowUnitsOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect } from "effect";
import { StoryScheduling } from "#stories/scheduling";
import { dmWindowUnitPage } from "#stories/units/dm";

export const dropDmWindowUnits = Effect.fn("stories.sweep.dropDmWindowUnits")(function* ({
  organizationId,
  sourceKeys,
}: DropDmWindowUnitsOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;

  if (!Array.isNonEmptyReadonlyArray(sourceKeys)) return 0;

  const keys = [...sourceKeys];
  const changedAt = new Date(yield* Clock.currentTimeMillis);
  const held = yield* db.storySource.findMany({
    where: { organizationId, sourceKey: { in: keys }, state: "active" },
    select: { storyId: true },
  });

  yield* Effect.forEach(
    Array.dedupe(Array.map(held, ({ storyId }) => storyId)),
    (storyId) => scheduling.markStoryDirty({ storyId, urgency: "normal" }),
    { discard: true },
  );
  yield* db.storySource.updateMany({
    where: { organizationId, sourceKey: { in: keys }, state: "active" },
    data: { state: "gone", stateChangedAt: changedAt, stateChangedByMemberId: null },
  });

  const dropped = yield* db.storyUnit.deleteMany({
    where: { organizationId, sourceKey: { in: keys } },
  });

  return dropped.count;
});

export const dmWindowSweepPage = Effect.fn("stories.sweep.dmWindowPage")(function* (
  options: StoryUnitPageOptions,
) {
  const page = yield* dmWindowUnitPage(options);
  const dropped = yield* dropDmWindowUnits({
    organizationId: options.organizationId,
    sourceKeys: page.superseded,
  });

  yield* Effect.annotateCurrentSpan({ "stories.sweep.dm_windows_superseded": dropped });

  return page;
});
