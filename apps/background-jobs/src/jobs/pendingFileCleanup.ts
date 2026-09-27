import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { makePendingFileCleanupDatabase } from "./pendingFileCleanup/database";
import {
  currentPendingFileCleanupCutoff,
  runPendingFileCleanupBatch,
} from "./pendingFileCleanup/run";
import { videoCleanupDeleters } from "./videoCleanup";

export const runPendingFileCleanup = Effect.fn("PendingFileCleanupJob.run")(function* () {
  const db = yield* PrismaService;
  const { agentAttachmentsBucket, deleteAgentAttachment, deleteFile } = yield* S3Service;

  const { deleteVideoResources } = yield* videoCleanupDeleters;
  const cutoff = yield* currentPendingFileCleanupCutoff();

  yield* runPendingFileCleanupBatch({
    agentAttachmentsBucket,
    cutoff,
    database: makePendingFileCleanupDatabase(db),
    deleteAgentAttachment,
    deleteFile,
    deleteVideoResources,
  });
});

export const PendingFileCleanup = createJob({
  id: "pending-file-cleanup",
  payload: Schema.Struct({}),
  run: Effect.fn("PendingFileCleanupJob.worker")(function* (_payload, _mutationId) {
    yield* runPendingFileCleanup();
  }),
});
