import { Cause, Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { runSlackImportCreateCircles } from "#slackImport/createCircles";
import { failImport, failureCodeFor } from "#slackImport/runState";

export const SlackImportCreateCircles = createJob({
  id: "slack-import-create-circles",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 4,
  run: Effect.fn("SlackImportCreateCirclesJob.run")(function* ({ importId }) {
    yield* runSlackImportCreateCircles(importId);
  }),
  onFinalFailure: ({ importId }: { importId: string }, cause) =>
    failImport({
      importId,
      stage: "circles",
      code: failureCodeFor(Cause.squash(cause)),
      track: "circles",
    }),
});
