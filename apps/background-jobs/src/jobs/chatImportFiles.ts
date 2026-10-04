import { PrismaService } from "@reintersect/database";
import { Effect, Schema } from "effect";
import { runFileTrickle } from "#chatImport/fileTrickle";
import { completeFileTrickle } from "#chatImport/finalize";
import { createJob } from "#lib/jobs/index";

export const ChatImportFiles = createJob({
  id: "chat-import-files",
  payload: Schema.Struct({ importId: Schema.String, seq: Schema.Int }),
  concurrency: 2,
  run: Effect.fn("ChatImportFilesJob.run")(function* ({ importId, seq }) {
    yield* runFileTrickle({ importId, seq });
  }),
  onFinalFailure: Effect.fn("ChatImportFilesJob.onFinalFailure")(function* ({ importId, seq }) {
    const db = yield* PrismaService;

    const unsettled = yield* db.chatImportFile.count({
      where: { importId, status: { in: ["pending", "downloading"] } },
    });

    yield* Effect.annotateCurrentSpan({
      "slack_import.id": importId,
      "slack_import.files.unsettled": unsettled,
    });
    yield* Effect.if(unsettled > 0, {
      onTrue: () =>
        Effect.logWarning("Chat import file transfer stopped; the stall sweep restarts the chain", {
          importId,
          seq,
        }),
      onFalse: () =>
        Effect.logWarning(
          "Chat import file transfer stopped after its last file; settling the track",
          {
            importId,
            seq,
          },
        ).pipe(Effect.zipRight(completeFileTrickle(importId))),
    });
  }),
});
