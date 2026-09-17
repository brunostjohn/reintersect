import type { MemoryBenchBase } from "#evals/memory/bench/ingest/base";
import type { MemoryBenchExtractionCache } from "#evals/memory/bench/ingest/cache";
import type { MemoryBenchIngestBudget } from "#evals/memory/bench/ingest/ingest";
import type { MemoryBenchScratch } from "#evals/memory/bench/ingest/scratch";
import type { MemoryBenchmarkCase } from "#evals/memory/bench/types";
import type { MemoryEvalHalt } from "#evals/memory/runs/halt";
import type { MemoryModelRoute } from "#memory/types";
import { Effect } from "effect";
import { memoryBenchAddedSessions, memoryBenchSkippedSessionIds } from "#evals/memory/bench/groups";
import { ingestMemoryBenchmarkCase } from "#evals/memory/bench/ingest/ingest";
import { insertMemoryBenchSessions } from "#evals/memory/bench/ingest/scratch";

export interface MemoryBenchCue {
  readonly conversationIds: ReadonlyArray<string>;
  readonly scratch: MemoryBenchScratch;
}

export interface PrepareMemoryBenchCueSessionOptions {
  readonly base: MemoryBenchBase;
  readonly benchCase: MemoryBenchmarkCase;
}

export const prepareMemoryBenchCueSession = Effect.fn("evals.memory.bench.prepareCue")(function* ({
  base,
  benchCase,
}: PrepareMemoryBenchCueSessionOptions) {
  const inserted = yield* insertMemoryBenchSessions({
    memberIdByHandle: base.scratch.memberIdByHandle,
    organizationId: base.scratch.organizationId,
    ownerMemberId: base.scratch.subject.memberId,
    scratchKey: benchCase.caseId,
    sessions: memoryBenchAddedSessions(benchCase),
  });

  const cue: MemoryBenchCue = {
    conversationIds: [...inserted.sessionConversationIds.values()],
    scratch: {
      ...base.scratch,
      sessionConversationIds: new Map([
        ...base.scratch.sessionConversationIds,
        ...inserted.sessionConversationIds,
      ]),
      turnMessageIds: new Map([...base.scratch.turnMessageIds, ...inserted.turnMessageIds]),
      teamIdByHandle: base.scratch.teamIdByHandle,
    },
  };

  return cue;
});

export interface IngestMemoryBenchCueOptions {
  readonly benchCase: MemoryBenchmarkCase;
  readonly budget?: MemoryBenchIngestBudget;
  readonly cache: MemoryBenchExtractionCache;
  readonly cue: MemoryBenchCue;
  readonly halt?: MemoryEvalHalt;
  readonly route?: MemoryModelRoute;
}

export const ingestMemoryBenchCue = Effect.fn("evals.memory.bench.ingestCue")(function* ({
  benchCase,
  budget,
  cache,
  cue,
  halt,
  route,
}: IngestMemoryBenchCueOptions) {
  return yield* ingestMemoryBenchmarkCase({
    benchCase,
    budget,
    cache,
    halt,
    onlySessionIds: benchCase.addedSessionIds,
    route,
    scratch: cue.scratch,
    skipSessionIds: memoryBenchSkippedSessionIds(benchCase),
  });
});
