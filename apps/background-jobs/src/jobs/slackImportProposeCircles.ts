import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { runCircleProposal } from "#slackImport/proposal";
import { transitionTrack } from "#slackImport/runState";

export const SlackImportProposeCircles = createJob({
  id: "slack-import-propose-circles",
  payload: Schema.Struct({ importId: Schema.String, request: Schema.Int }),
  concurrency: 4,
  run: Effect.fn("SlackImportProposeCirclesJob.run")(function* ({ importId, request }) {
    yield* runCircleProposal({ importId, request });
  }),
  onFinalFailure: ({ importId }: { importId: string }) =>
    transitionTrack({
      importId,
      track: "proposal",
      from: ["queued", "running"],
      to: "failed",
    }),
});
