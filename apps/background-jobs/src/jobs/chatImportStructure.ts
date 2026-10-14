import { Effect, Schema } from "effect";
import { runStructureStep, skipFailedStructureStep } from "#chatImport/structure/step";
import { createJob } from "#lib/jobs/index";

const ChatImportStructurePayload = Schema.Struct({
  importId: Schema.String,
  step: Schema.Number,
  restartKey: Schema.optional(Schema.String),
});

export const ChatImportStructure = createJob({
  id: "chat-import-structure",
  payload: ChatImportStructurePayload,
  concurrency: 2,
  run: Effect.fn("ChatImportStructureJob.run")(function* ({ importId, step }) {
    const outcome = yield* runStructureStep({ importId, step });

    yield* Effect.annotateCurrentSpan({ "chat_import.structure.outcome": outcome });
  }),
  onFinalFailure: ({ importId, step }: typeof ChatImportStructurePayload.Type) =>
    skipFailedStructureStep({ importId, step }).pipe(
      Effect.tap((skipped) =>
        Effect.logWarning("A chat import structure step failed for good; moving past it", {
          importId,
          step,
          skipped,
        }),
      ),
    ),
});
