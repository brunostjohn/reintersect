import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Effect } from "effect";
import { PendingFileCleanupDefinition } from "#jobDefinitions/pendingFileCleanup";
import { implementJob } from "#lib/jobs/index";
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

export const PendingFileCleanup = implementJob(PendingFileCleanupDefinition, {
  run: Effect.fn("PendingFileCleanupJob.worker")(function* (_payload, _mutationId) {
    yield* runPendingFileCleanup();
  }),
});
