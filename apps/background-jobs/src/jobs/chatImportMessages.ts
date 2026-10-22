import { Cause, Effect } from "effect";
import { runChatImportMessages } from "#chatImport/messages";
import { failExportPart } from "#chatImport/messagesTrack";
import { failureCodeFor } from "#chatImport/runState";
import { ChatImportMessagesDefinition } from "#jobDefinitions/chatImportMessages";
import { implementJob } from "#lib/jobs/index";

export const ChatImportMessages = implementJob(ChatImportMessagesDefinition, {
  run: Effect.fn("ChatImportMessagesJob.run")(function* ({ partId }) {
    yield* runChatImportMessages(partId);
  }),
  onFinalFailure: ({ partId }: { partId: string }, cause) =>
    failExportPart({ partId, code: failureCodeFor(Cause.squash(cause)) }),
});
