import { AgentMemory, scopeKey } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Schema } from "effect";
import { invalidatePublicRecaps } from "#calls/publicRecapInvalidation";
import { CallScheduling } from "#calls/scheduling";
import { createJob } from "#lib/jobs/index";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";

const PurgeCallRecapPayload = Schema.Struct({ callId: Schema.String });

export const purgeCallRecap = Effect.fn("calls.recap.purge")(function* ({
  callId,
}: typeof PurgeCallRecapPayload.Type) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;
  const searchSync = yield* SearchSyncScheduler;
  const memoryScheduling = yield* MemoryScheduling;
  const callScheduling = yield* CallScheduling;

  yield* Effect.annotateCurrentSpan({ "call.id": callId });

  const call = yield* db.call
    .findUnique({
      where: { id: callId },
      select: { organizationId: true, transcriptVersion: true, recapDeletedAt: true },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.map(Option.filter((row) => row.recapDeletedAt !== null)),
    );

  if (Option.isNone(call)) {
    return yield* Effect.logInfo("Skipped purging a recap that wasn't deleted", { callId });
  }

  const { organizationId, transcriptVersion } = call.value;
  const learned = yield* db.agentMemory.findMany({
    where: { organizationId, ...AGENT_MEMORY_CURRENT_WHERE, provenance: { some: { callId } } },
    select: { id: true, provenance: { select: { callId: true } } },
  });
  const onlyFromCall = Array.filterMap(learned, ({ id, provenance }) =>
    Option.liftPredicate(id, () => Array.every(provenance, (row) => row.callId === callId)),
  );
  const retraction = yield* agentMemory.retractMemories({
    organizationId,
    memoryIds: onlyFromCall,
  });

  yield* db.agentMemoryProvenance.deleteMany({ where: { callId } });

  yield* Effect.forEach(
    retraction.retracted,
    (memoryId) => searchSync.scheduleMemorySync(memoryId),
    { concurrency: 4, discard: true },
  );
  yield* Effect.forEach(
    Array.dedupe(Array.map(retraction.touchedScopes, scopeKey)),
    (key) =>
      memoryScheduling.scheduleProfileRefresh({
        bypassThrottle: true,
        organizationId,
        scopeKey: key,
      }),
    { concurrency: 1, discard: true },
  );
  yield* searchSync.scheduleCallTranscriptSync({ callId, transcriptVersion });
  yield* callScheduling.scheduleRemoveCallNotifications(callId);
  yield* invalidatePublicRecaps({ callIds: [callId] });
  yield* Effect.annotateCurrentSpan({ "memory.retracted": retraction.retracted.length });
});

export const PurgeCallRecap = createJob({
  id: "purge-call-recap",
  payload: PurgeCallRecapPayload,
  run: purgeCallRecap,
});
