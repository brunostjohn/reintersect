import { Cause, Effect } from "effect";
import { failImport, failureCodeFor } from "#chatImport/runState";
import { runChatImportSnapshot } from "#chatImport/slack/snapshot";
import { ChatImportSlackSnapshotDefinition } from "#jobDefinitions/chatImportSlackSnapshot";
import { implementJob } from "#lib/jobs/index";

export const ChatImportSlackSnapshot = implementJob(ChatImportSlackSnapshotDefinition, {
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
