import { Cause, Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { failImport, failureCodeFor } from "#slackImport/runState";
import { runSlackImportSnapshot } from "#slackImport/snapshot";

export const SlackImportSnapshot = createJob({
  id: "slack-import-snapshot",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 4,
  run: Effect.fn("SlackImportSnapshotJob.run")(function* ({ importId }) {
    yield* runSlackImportSnapshot(importId);
  }),
  onFinalFailure: ({ importId }: { importId: string }, cause) =>
    failImport({
      importId,
      stage: "snapshot",
      code: failureCodeFor(Cause.squash(cause)),
      track: "snapshot",
    }),
});
