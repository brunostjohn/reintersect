import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { importSlackAvatars } from "#slackImport/avatars";

export const SlackImportAvatars = createJob({
  id: "slack-import-avatars",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("SlackImportAvatarsJob.run")(function* ({ importId }) {
    yield* importSlackAvatars(importId);
  }),
  onFinalFailure: ({ importId }: { importId: string }) =>
    Effect.logWarning("Slack profile picture import exhausted its attempts", { importId }),
});
