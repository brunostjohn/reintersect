import { Cause, Effect } from "effect";
import { runChatImportCreateCircles } from "#chatImport/createCircles";
import { failImport, failureCodeFor } from "#chatImport/runState";
import { ChatImportCreateCirclesDefinition } from "#jobDefinitions/chatImportCreateCircles";
import { implementJob } from "#lib/jobs/index";

export const ChatImportCreateCircles = implementJob(ChatImportCreateCirclesDefinition, {
  run: Effect.fn("ChatImportCreateCirclesJob.run")(function* ({ importId }) {
    yield* runChatImportCreateCircles(importId);
  }),
  onFinalFailure: ({ importId }: { importId: string }, cause) =>
    failImport({
      importId,
      stage: "circles",
      code: failureCodeFor(Cause.squash(cause)),
      track: "circles",
    }),
});
