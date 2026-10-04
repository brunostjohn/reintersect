import { Effect, Schema } from "effect";
import { finalizeChatImport } from "#chatImport/finalize";
import { createJob } from "#lib/jobs/index";

const ChatImportFinalizePayload = Schema.Struct({
  importId: Schema.String,
  reason: Schema.Literal("completed", "cancelled", "idle"),
});

export const ChatImportFinalize = createJob({
  id: "chat-import-finalize",
  payload: ChatImportFinalizePayload,
  run: Effect.fn("ChatImportFinalizeJob.run")(function* ({ importId, reason }) {
    yield* finalizeChatImport({ importId, reason });
  }),
  onFinalFailure: ({ importId, reason }: typeof ChatImportFinalizePayload.Type) =>
    Effect.logWarning("Chat import finalization exhausted its attempts", { importId, reason }),
});
