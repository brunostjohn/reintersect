import type { StoryHumanEditSession } from "@reintersect/story-doc";
import type { ClosedEditSession } from "#collab/owner/types";
import { Array, Context, Effect, Schema } from "effect";
import { STORY_COLLAB_EDIT_RECORD_TIMEOUT } from "#collab/config";
import { sessionRecord, visibleChange } from "#collab/owner/editSessions";

const RECORD_CONCURRENCY = 8;

export class StoryEditRecordError extends Schema.TaggedError<StoryEditRecordError>()(
  "StoryEditRecordError",
  { storyId: Schema.String, blockId: Schema.String },
) {}

export interface StoryEditSinkShape {
  readonly record: (session: StoryHumanEditSession) => Effect.Effect<void, StoryEditRecordError>;
  readonly requestSearchSync: (storyId: string) => Effect.Effect<void>;
}

export class StoryEditSink extends Context.Tag("@reintersect/backend/collab/StoryEditSink")<
  StoryEditSink,
  StoryEditSinkShape
>() {}

interface RecordEditSessionsOptions {
  readonly storyId: string;
  readonly sessions: ReadonlyArray<ClosedEditSession>;
}

export const recordEditSessions = Effect.fn("collab.owner.recordEditSessions")(function* ({
  storyId,
  sessions,
}: RecordEditSessionsOptions) {
  const sink = yield* StoryEditSink;

  const records = Array.filterMap(sessions, (session) => sessionRecord(storyId, session));
  const unattributed =
    Array.filter(sessions, (session) => visibleChange(session)).length - records.length;

  yield* Effect.annotateCurrentSpan({
    storyId,
    sessions: sessions.length,
    records: records.length,
  });
  yield* Effect.logInfo("Closed story edit sessions without known editors", {
    storyId,
    sessions: unattributed,
  }).pipe(Effect.when(() => unattributed > 0));
  yield* Effect.forEach(
    records,
    (record) =>
      sink.record(record).pipe(
        Effect.timeout(STORY_COLLAB_EDIT_RECORD_TIMEOUT),
        Effect.catchTags({
          StoryEditRecordError: () =>
            Effect.logWarning("Couldn't record a story edit session", { storyId }),
          TimeoutException: () =>
            Effect.logWarning("Recording a story edit session timed out", { storyId }),
        }),
      ),
    { concurrency: RECORD_CONCURRENCY, discard: true },
  );
});
