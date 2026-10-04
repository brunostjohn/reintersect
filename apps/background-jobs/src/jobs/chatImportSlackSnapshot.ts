import { Cause, Effect, Schema } from "effect";
import { failImport, failureCodeFor } from "#chatImport/runState";
import { runChatImportSnapshot } from "#chatImport/slack/snapshot";
import { createJob } from "#lib/jobs/index";

export const ChatImportSlackSnapshot = createJob({
  id: "chat-import-snapshot",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 4,
  run: Effect.fn("ChatImportSlackSnapshotJob.run")(function* ({ importId }) {
    yield* runChatImportSnapshot(importId);
  }),
  onFinalFailure: ({ importId }: { importId: string }, cause) =>
    failImport({
      importId,
      stage: "snapshot",
      code: failureCodeFor(Cause.squash(cause)),
      track: "snapshot",
    }),
});
