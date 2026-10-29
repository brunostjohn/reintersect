import type { StoryAgentRunRecord } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { captureRunUndone } from "./analytics.ts";
import { revertRunWrites, StoryRunRevert } from "./revert.ts";
import { deleteRunRevisions } from "./revision.ts";
import { settleUndo } from "./runState.ts";

export const STORY_UNDONE_STEER_OUTCOME = "undone";

export const undoStoryRun = Effect.fn("stories.interactive.undo")(function* (
  run: StoryAgentRunRecord,
) {
  const db = yield* PrismaService;

  const revert = yield* revertRunWrites({ run, writeIdBase: `${run.id}:undo` });
  const reverted = StoryRunRevert.$is("Reverted")(revert);
  const moved = yield* settleUndo({ runId: run.id, state: reverted ? "undone" : "undoConflict" });

  yield* Effect.annotateCurrentSpan({
    "stories.interactive.revert": revert._tag,
    "stories.interactive.settled": moved,
  });

  if (!moved) return;

  yield* Effect.when(
    deleteRunRevisions({ storyId: run.storyId, writeIds: run.writeIds }),
    () => reverted,
  );
  yield* Effect.when(
    db.storySteer.updateMany({
      where: { storyId: run.storyId, runId: run.id },
      data: { outcome: STORY_UNDONE_STEER_OUTCOME },
    }),
    () => reverted,
  );
  yield* captureRunUndone({
    run,
    outcome: StoryRunRevert.$match(revert, {
      Reverted: () => "undone" as const,
      Conflict: () => "conflict" as const,
      Narrowed: () => "narrowed" as const,
    }),
  });
});
