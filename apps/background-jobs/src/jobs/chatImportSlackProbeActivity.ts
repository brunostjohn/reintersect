import { Effect } from "effect";
import { transitionTrack } from "#chatImport/runState";
import { runActivityProbe } from "#chatImport/slack/activityProbe";
import { ChatImportSlackProbeActivityDefinition } from "#jobDefinitions/chatImportSlackProbeActivity";
import { implementJob } from "#lib/jobs/index";

export const ChatImportSlackProbeActivity = implementJob(ChatImportSlackProbeActivityDefinition, {
  run: Effect.fn("ChatImportSlackProbeActivityJob.run")(function* ({ importId }) {
    yield* runActivityProbe(importId);
  }),
  onFinalFailure: ({ importId }: { importId: string }) =>
    transitionTrack({ importId, track: "probe", from: ["queued", "running"], to: "failed" }),
});
