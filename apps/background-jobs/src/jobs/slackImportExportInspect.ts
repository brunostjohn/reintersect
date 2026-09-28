import { Cause, Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { runExportInspect } from "#slackImport/inspect";
import { failExportPart } from "#slackImport/messages";
import { failureCodeFor } from "#slackImport/runState";

export const SlackImportExportInspect = createJob({
  id: "slack-import-export-inspect",
  payload: Schema.Struct({ partId: Schema.String }),
  concurrency: 1,
  run: Effect.fn("SlackImportExportInspectJob.run")(function* ({ partId }) {
    yield* runExportInspect(partId);
  }),
  onFinalFailure: ({ partId }: { partId: string }, cause) =>
    failExportPart({ partId, code: failureCodeFor(Cause.squash(cause)) }),
});
