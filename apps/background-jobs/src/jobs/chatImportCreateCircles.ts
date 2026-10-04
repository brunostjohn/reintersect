import { Cause, Effect, Schema } from "effect";
import { runChatImportCreateCircles } from "#chatImport/createCircles";
import { failImport, failureCodeFor } from "#chatImport/runState";
import { createJob } from "#lib/jobs/index";

export const ChatImportCreateCircles = createJob({
  id: "chat-import-create-circles",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 4,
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
