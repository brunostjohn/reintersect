import { Effect } from "effect";
import {
  runImportHistoryPromises,
  skipImportHistoryPromisesPage,
} from "#dmExtras/promises/importHistory";
import {
  ChatImportHistoryPromisesDefinition,
  type ChatImportHistoryPromisesPayload,
} from "#jobDefinitions/chatImportHistoryPromises";
import { implementJob } from "#lib/jobs/index";

export const ChatImportHistoryPromises = implementJob(ChatImportHistoryPromisesDefinition, {
  run: Effect.fn("ChatImportHistoryPromisesJob.run")(function* ({ importId, cursor }) {
    const created = yield* runImportHistoryPromises({ importId, cursor });

    yield* Effect.annotateCurrentSpan({ "chat_import.history_promises.created": created });
  }),
  onFinalFailure: ({ importId, cursor }: typeof ChatImportHistoryPromisesPayload.Type) =>
    skipImportHistoryPromisesPage({ importId, cursor }).pipe(
      Effect.tap(() =>
        Effect.logWarning("A chat import history promises page failed for good; moving past it", {
          importId,
          cursor,
        }),
      ),
    ),
});
