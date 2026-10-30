import { Effect, Option } from "effect";
import { bindImportReferencesPage, skipFailedReferencesPage } from "#chatImport/references/run";
import {
  ChatImportBindReferencesDefinition,
  type ChatImportBindReferencesPayload,
} from "#jobDefinitions/chatImportBindReferences";
import { implementJob } from "#lib/jobs/index";

export const ChatImportBindReferences = implementJob(ChatImportBindReferencesDefinition, {
  run: Effect.fn("ChatImportBindReferencesJob.run")(function* ({ importId, source, cursor }) {
    const next = yield* bindImportReferencesPage({ importId, source, cursor });

    yield* Effect.annotateCurrentSpan({ "chat_import.references.continues": Option.isSome(next) });
  }),
  onFinalFailure: ({ importId, source, cursor }: typeof ChatImportBindReferencesPayload.Type) =>
    skipFailedReferencesPage({ importId, source, cursor }).pipe(
      Effect.tap((next) =>
        Effect.logWarning("A chat import reference page failed for good; moving past it", {
          importId,
          source,
          cursor,
          continues: Option.isSome(next),
        }),
      ),
    ),
});
