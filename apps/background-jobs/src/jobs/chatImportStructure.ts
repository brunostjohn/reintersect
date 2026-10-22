import { Effect } from "effect";
import { runStructureStep, skipFailedStructureStep } from "#chatImport/structure/step";
import {
  ChatImportStructureDefinition,
  type ChatImportStructurePayload,
} from "#jobDefinitions/chatImportStructure";
import { implementJob } from "#lib/jobs/index";

export const ChatImportStructure = implementJob(ChatImportStructureDefinition, {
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
