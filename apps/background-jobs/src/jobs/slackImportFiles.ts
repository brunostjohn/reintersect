import { PrismaService } from "@reintersect/database";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { runFileTrickle } from "#slackImport/fileTrickle";
import { completeFileTrickle } from "#slackImport/finalize";

export const SlackImportFiles = createJob({
  id: "slack-import-files",
  payload: Schema.Struct({ importId: Schema.String, seq: Schema.Int }),
  concurrency: 2,
  run: Effect.fn("SlackImportFilesJob.run")(function* ({ importId, seq }) {
    yield* runFileTrickle({ importId, seq });
  }),
  onFinalFailure: Effect.fn("SlackImportFilesJob.onFinalFailure")(function* ({ importId, seq }) {
    const db = yield* PrismaService;

    const unsettled = yield* db.slackImportFile.count({
      where: { importId, status: { in: ["pending", "downloading"] } },
    });

    yield* Effect.annotateCurrentSpan({
      "slack_import.id": importId,
      "slack_import.files.unsettled": unsettled,
    });
    yield* Effect.if(unsettled > 0, {
      onTrue: () =>
        Effect.logWarning("Slack file transfer stopped; the stall sweep restarts the chain", {
          importId,
          seq,
        }),
      onFalse: () =>
        Effect.logWarning("Slack file transfer stopped after its last file; settling the track", {
          importId,
          seq,
        }).pipe(Effect.zipRight(completeFileTrickle(importId))),
    });
  }),
});
