import type { KeptProvenance } from "@reintersect/agent-memory";
import type { AnalyticsSubject } from "@reintersect/effect/services";
import { AgentMemory } from "@reintersect/agent-memory";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { settleCounterpartNudges } from "#activity/counterpartNudges";
import { SearchSyncScheduler } from "#services/searchSync";

export type CounterpartPromiseKeptVia = "call" | "tap";

export interface KeepCounterpartPromiseOptions {
  readonly callId: string;
  readonly keptAt: Date;
  readonly memoryId: string;
  readonly organizationId: string;
  readonly provenance: KeptProvenance;
  readonly subject: AnalyticsSubject;
  readonly via: CounterpartPromiseKeptVia;
}

export const keepCounterpartPromise = Effect.fn("calls.counterparts.keep")(function* ({
  callId,
  keptAt,
  memoryId,
  organizationId,
  provenance,
  subject,
  via,
}: KeepCounterpartPromiseOptions) {
  const agentMemory = yield* AgentMemory;
  const analytics = yield* AnalyticsService;
  const searchSync = yield* SearchSyncScheduler;

  yield* Effect.annotateCurrentSpan({
    "calls.counterpart_promise.memory_id": memoryId,
    "calls.counterpart_promise.via": via,
  });
  yield* settleCounterpartNudges({ memoryId, actorId: subject.memberId });
  yield* agentMemory.markKept({ keptAt, memoryId, organizationId, provenance });
  yield* analytics.forSubject(subject).capture("counterpart_promise_kept", {
    $insert_id: `counterpart-promise-kept-${memoryId}`,
    call_id: callId,
    via,
  });
  yield* searchSync.scheduleMemorySync(memoryId).pipe(
    Effect.catchAll((error) =>
      Effect.logWarning("Left a kept counterpart promise for the nightly search reindex", {
        errorTag: error._tag,
        memoryId,
      }),
    ),
  );
});
