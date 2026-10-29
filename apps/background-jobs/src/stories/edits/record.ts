import type { Cause } from "effect";
import type { RecordStoryEditInput } from "./types.ts";
import { Effect, Option } from "effect";
import { captureStoryEditRecorded } from "./analytics.ts";
import { storyEditKey } from "./contract.ts";
import { onSteersRecorded, requestStoryMemory } from "./hooks.ts";
import { notifyNewMentions } from "./mentions.ts";
import { recordEditSteer } from "./steer.ts";
import { loadEditedStory } from "./story.ts";
import { editChangesMeaning, storyBlockText } from "./text.ts";

export const recordStoryEdit = Effect.fn("stories.edits.record")(function* ({
  session,
}: RecordStoryEditInput) {
  const key = storyEditKey(session);

  yield* Effect.annotateCurrentSpan({
    "story.id": session.storyId,
    "story.block_id": session.blockId,
    "story.edit.attribution": session.attribution,
    "story.edit.members": session.memberIds.length,
  });

  const story = yield* loadEditedStory(session.storyId);

  if (Option.isNone(story)) {
    return yield* Effect.logInfo("Skipped an edit to a story that no longer exists", {
      storyId: session.storyId,
      blockId: session.blockId,
    });
  }

  const context = { session, story: story.value, key };
  const steerId = yield* recordEditSteer(context);

  yield* notifyNewMentions({ session, steerId, key });
  yield* captureStoryEditRecorded(context);
  yield* onSteersRecorded({ storyId: session.storyId, gate: session.gate });
  yield* requestStoryMemory({ steerId }).pipe(
    Effect.when(() =>
      editChangesMeaning({
        before: storyBlockText(session.before),
        after: storyBlockText(session.after),
      }),
    ),
  );
});

export const logStoryEditRecordFailure = (
  { session }: RecordStoryEditInput,
  cause: Cause.Cause<unknown>,
) =>
  Effect.logError("Couldn't record a story edit as a steer", {
    storyId: session.storyId,
    blockId: session.blockId,
    endedAt: session.endedAt,
    cause,
  });
