import { Effect } from "effect";
import { createJob } from "#lib/jobs/index";
import { MemoryBackfillPayloadSchema, runMemoryBackfill } from "#memory/backfill";
import { logMemoryOff, memoryEnabled } from "#memory/flag";

export const BackfillAgentMemory = createJob({
  id: "backfill-agent-memory",
  payload: MemoryBackfillPayloadSchema,
  concurrency: 1,
  run: Effect.fn("jobs.backfillAgentMemory")(function* (payload) {
    yield* Effect.annotateCurrentSpan({
      organizationId: payload.organizationId,
      phase: payload.phase,
      runId: payload.runId,
    });

    const enabled = yield* memoryEnabled({ organizationId: payload.organizationId });

    if (!enabled) {
      return yield* logMemoryOff({
        job: "backfill-agent-memory",
        organizationId: payload.organizationId,
      });
    }

    yield* runMemoryBackfill(payload);
  }),
});
