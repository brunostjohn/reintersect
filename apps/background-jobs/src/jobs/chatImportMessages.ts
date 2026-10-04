import { Cause, Effect, Schema } from "effect";
import { runChatImportMessages } from "#chatImport/messages";
import { failExportPart } from "#chatImport/messagesTrack";
import { failureCodeFor } from "#chatImport/runState";
import { createJob } from "#lib/jobs/index";

export const ChatImportMessages = createJob({
  id: "chat-import-messages",
  payload: Schema.Struct({ partId: Schema.String }),
  concurrency: 1,
  run: Effect.fn("ChatImportMessagesJob.run")(function* ({ partId }) {
    yield* runChatImportMessages(partId);
  }),
  onFinalFailure: ({ partId }: { partId: string }, cause) =>
    failExportPart({ partId, code: failureCodeFor(Cause.squash(cause)) }),
});
