import { Effect } from "effect";
import { runCircleProposal } from "#chatImport/proposal";
import { transitionTrack } from "#chatImport/runState";
import { ChatImportProposeCirclesDefinition } from "#jobDefinitions/chatImportProposeCircles";
import { implementJob } from "#lib/jobs/index";

export const ChatImportProposeCircles = implementJob(ChatImportProposeCirclesDefinition, {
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
