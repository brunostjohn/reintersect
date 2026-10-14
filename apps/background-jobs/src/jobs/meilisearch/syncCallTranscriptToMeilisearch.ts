import type { CallTranscriptRow } from "./callTranscriptDocuments";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, Match, Option, Schema } from "effect";
import { callsEnabled } from "#calls/flag";
import { createJob } from "#lib/jobs/index";
import { buildCallDocuments } from "./callDocuments";
import { CALL_TRANSCRIPT_SELECT, circleCallTranscriptRow } from "./callTranscriptDocuments";
import { filterEquals, filterExcludingIds } from "./filters";

const SYNC_CALL_TRANSCRIPT_JOB_ID = "sync-call-transcript-to-meilisearch";

const SyncCallTranscriptPayload = Schema.Struct({
  callId: Schema.String,
  transcriptVersion: Schema.Number,
});

const removeCallDocuments = Effect.fn("meilisearch.removeCallDocuments")(function* (
  callId: string,
) {
  const meilisearch = yield* MeilisearchService;

  const task = yield* meilisearch.calls.deleteDocuments({
    filter: filterEquals("callId", callId),
  });
  yield* meilisearch.waitForTask(task.taskUid);
});

const isIndexableVersion = (call: CallTranscriptRow, transcriptVersion: number) =>
  call.status === "ended" &&
  call.transcriptVersion === transcriptVersion &&
  Match.value(call.processingStatus).pipe(
    Match.when("ready", () => call.summaryTranscriptVersion === transcriptVersion),
    Match.when("skipped", () => true),
    Match.orElse(() => false),
  );

const indexCall = Effect.fn("meilisearch.indexCall")(function* (call: CallTranscriptRow) {
  const meilisearch = yield* MeilisearchService;
  const analytics = yield* AnalyticsService;

  const { chat, documents, turns } = yield* buildCallDocuments(call);

  const addTask = yield* meilisearch.calls.addDocuments(documents);
  yield* meilisearch.waitForTask(addTask.taskUid);

  const deleteTask = yield* meilisearch.calls.deleteDocuments({
    filter: filterExcludingIds(
      filterEquals("callId", call.id),
      Array.map(documents, ({ id }) => id),
    ),
  });
  yield* meilisearch.waitForTask(deleteTask.taskUid);

  yield* analytics
    .forSubject({
      circleId: call.teamId,
      memberId: call.createdById,
      orgId: call.organizationId,
      userId: call.createdBy.userId,
    })
    .capture("call_transcript_indexed", {
      $insert_id: `call-transcript-indexed-${call.id}-v${call.transcriptVersion}`,
      call_id: call.id,
      chat_count: chat.length,
      transcript_version: call.transcriptVersion,
      turn_count: turns.length,
    });
});

export const syncCallTranscriptToMeilisearch = Effect.fn("SyncCallTranscriptToMeilisearchJob.run")(
  function* ({ callId, transcriptVersion }: typeof SyncCallTranscriptPayload.Type) {
    const db = yield* PrismaService;

    const found = yield* db.call
      .findUnique({ select: CALL_TRANSCRIPT_SELECT, where: { id: callId, recapDeletedAt: null } })
      .pipe(
        Effect.map(Option.fromNullable),
        Effect.map(Option.filter(({ status }) => status !== "cancelled")),
        Effect.map(Option.flatMap(circleCallTranscriptRow)),
      );

    if (Option.isNone(found)) return yield* removeCallDocuments(callId);

    const call = found.value;

    if (!isIndexableVersion(call, transcriptVersion)) {
      return yield* Effect.logDebug("Skipped a call that is stale or still processing", {
        callId,
        currentVersion: call.transcriptVersion,
        processingStatus: call.processingStatus,
        transcriptVersion,
      });
    }

    const enabled = yield* callsEnabled({ organizationId: call.organizationId });

    if (!enabled) {
      return yield* Effect.logInfo("Skipped call indexing because calls are turned off", {
        callId,
        organizationId: call.organizationId,
      });
    }

    yield* indexCall(call);
  },
);

export const SyncCallTranscriptToMeilisearch = createJob({
  id: SYNC_CALL_TRANSCRIPT_JOB_ID,
  payload: SyncCallTranscriptPayload,
  concurrency: 1,
  run: syncCallTranscriptToMeilisearch,
});
