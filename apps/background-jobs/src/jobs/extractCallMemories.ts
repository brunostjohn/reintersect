import type { MemoryCall } from "#memory/callSelect";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { CALL_SELECT, circleMemoryCall } from "#memory/callSelect";
import { buildCallMemorySource } from "#memory/callSource";
import { withMemoryExtractionLock } from "#memory/extractionLock";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { localDateFor } from "#memory/observedOn";
import { runMemoryExtraction } from "#memory/runExtraction";
import { MemoryScheduling } from "#memory/scheduling";

const JOB_ID = "extract-call-memories";

interface ExtractCallTranscriptOptions {
  readonly call: MemoryCall;
  readonly transcriptVersion: number;
}

const extractCallTranscript = Effect.fn("memory.extractCallTranscript")(function* ({
  call,
  transcriptVersion,
}: ExtractCallTranscriptOptions) {
  const memoryScheduling = yield* MemoryScheduling;

  const now = new Date(yield* Clock.currentTimeMillis);
  const built = yield* buildCallMemorySource({
    call,
    currentDate: localDateFor(now, call.createdBy.timeZone ?? undefined),
    transcriptVersion,
  });

  if (Option.isNone(built)) {
    return yield* Effect.logInfo("Skipped call memory extraction without a usable summary", {
      callId: call.id,
      transcriptVersion,
    });
  }
  if (Array.isEmptyReadonlyArray(built.value.source.newMessages)) return;

  const extracted = yield* runMemoryExtraction({
    advanceCursor: Effect.void,
    analytics: {
      codingConversation: false,
      insertId: `memory-call-${call.id}-v${transcriptVersion}`,
      postId: call.postId,
      sourceKind: "call",
      toolEvidenceChars: 0,
      toolEvidenceParts: 0,
      trigger: "call",
      windowTruncated: built.value.truncated,
    },
    now,
    organizationId: call.organizationId,
    owner: Option.some({
      memberId: call.createdById,
      orgId: call.organizationId,
      userId: call.createdBy.userId,
    }),
    source: built.value.source,
  });

  yield* Effect.forEach(
    extracted.clarifications,
    ({ candidateMemberIds, newHolderMemberId, question, role, roleSlug }) =>
      memoryScheduling.scheduleMemoryClarification({
        candidateMemberIds,
        newHolderMemberId,
        postId: call.postId,
        question,
        role,
        roleSlug,
      }),
    { concurrency: 1, discard: true },
  );
});

export const ExtractCallMemories = createJob({
  id: JOB_ID,
  payload: Schema.Struct({ callId: Schema.String, transcriptVersion: Schema.Number }),
  concurrency: 2,
  run: Effect.fn("jobs.extractCallMemories")(function* ({ callId, transcriptVersion }) {
    const db = yield* PrismaService;

    const found = yield* db.call
      .findUnique({ where: { id: callId }, select: CALL_SELECT })
      .pipe(Effect.map((row) => Option.flatMap(Option.fromNullable(row), circleMemoryCall)));

    if (Option.isNone(found)) return;

    const call = found.value;
    const enabled = yield* memoryEnabled({
      organizationId: call.organizationId,
      userId: call.createdBy.userId,
    });

    if (!enabled) {
      return yield* logMemoryOff({ job: JOB_ID, organizationId: call.organizationId });
    }

    yield* withMemoryExtractionLock({
      key: `agent-memory::extract::call::${callId}`,
      onBusy: Effect.logInfo("Another run holds the call memory extraction lock", {
        callId,
        transcriptVersion,
      }),
      run: extractCallTranscript({ call, transcriptVersion }),
    });
  }),
});
