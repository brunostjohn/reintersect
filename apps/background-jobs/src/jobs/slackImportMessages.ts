import { Cause, Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { failExportPart, runSlackImportMessages } from "#slackImport/messages";
import { failureCodeFor } from "#slackImport/runState";

export const SlackImportMessages = createJob({
  id: "slack-import-messages",
  payload: Schema.Struct({ partId: Schema.String }),
  concurrency: 1,
  run: Effect.fn("SlackImportMessagesJob.run")(function* ({ partId }) {
    yield* runSlackImportMessages(partId);
  }),
  onFinalFailure: ({ partId }: { partId: string }, cause) =>
    failExportPart({ partId, code: failureCodeFor(Cause.squash(cause)) }),
});
