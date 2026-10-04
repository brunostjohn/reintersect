import { Effect, Schema } from "effect";
import { transitionTrack } from "#chatImport/runState";
import { runActivityProbe } from "#chatImport/slack/activityProbe";
import { createJob } from "#lib/jobs/index";

export const ChatImportSlackProbeActivity = createJob({
  id: "chat-import-probe-activity",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("ChatImportSlackProbeActivityJob.run")(function* ({ importId }) {
    yield* runActivityProbe(importId);
  }),
  onFinalFailure: ({ importId }: { importId: string }) =>
    transitionTrack({ importId, track: "probe", from: ["queued", "running"], to: "failed" }),
});
