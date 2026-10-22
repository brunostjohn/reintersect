import { Effect } from "effect";
import { finalizeChatImport } from "#chatImport/finalize";
import {
  ChatImportFinalizeDefinition,
  type ChatImportFinalizePayload,
} from "#jobDefinitions/chatImportFinalize";
import { implementJob } from "#lib/jobs/index";

export const ChatImportFinalize = implementJob(ChatImportFinalizeDefinition, {
  run: Effect.fn("ChatImportFinalizeJob.run")(function* ({ importId, reason }) {
    yield* finalizeChatImport({ importId, reason });
  }),
  onFinalFailure: ({ importId, reason }: typeof ChatImportFinalizePayload.Type) =>
    Effect.logWarning("Chat import finalization exhausted its attempts", { importId, reason }),
});
