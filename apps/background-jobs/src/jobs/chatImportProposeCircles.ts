import { Effect, Schema } from "effect";
import { runCircleProposal } from "#chatImport/proposal";
import { transitionTrack } from "#chatImport/runState";
import { createJob } from "#lib/jobs/index";

export const ChatImportProposeCircles = createJob({
  id: "chat-import-propose-circles",
  payload: Schema.Struct({ importId: Schema.String, request: Schema.Int }),
  concurrency: 4,
  run: Effect.fn("ChatImportProposeCirclesJob.run")(function* ({ importId, request }) {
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
