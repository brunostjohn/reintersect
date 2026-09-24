import type { MemoryScope, MemorySubject } from "@reintersect/agent-memory";
import type {
  ConsolidationCandidateGroup,
  ConsolidationRunResult,
} from "#memory/consolidation/types";
import { AgentMemory, highestSalience, scopeKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Config, Effect, HashMap, Option, pipe } from "effect";
import { canonicalMemory, consolidationPromptGroup } from "#memory/consolidation/canonical";
import {
  gatherConsolidationGroups,
  MEMORY_CONSOLIDATION_MAX_GROUPS,
} from "#memory/consolidation/groups";
import { refreshWorkspaceKnowHow } from "#memory/consolidation/knowHow";
import { consolidationVerdicts } from "#memory/consolidation/verdict";
import { recordConflictInitiations } from "#memory/initiations/triggers";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";

const MEMORY_CONSOLIDATION_COST_CAP_USD = Config.number("MEMORY_CONSOLIDATION_COST_CAP_USD").pipe(
  Config.withDefault(2),
);

const MEMORY_CONSOLIDATION_KEEP_HOPS = 2;

const CONSOLIDATION_EPOCH = new Date(0);

export interface ConsolidateOrganizationOptions {
  readonly now: Date;
  readonly organizationId: string;
}

interface RunConsolidationOptions extends ConsolidateOrganizationOptions {
  readonly since: Date;
}

interface ApplyMergeOptions {
  readonly canonicalText: string;
  readonly group: ConsolidationCandidateGroup;
  readonly now: Date;
  readonly organizationId: string;
}

interface AppliedMerge {
  readonly canonicalId: string;
  readonly promoted: boolean;
  readonly scope: MemoryScope;
  readonly supersededIds: ReadonlyArray<string>;
}

const NOTHING_CHANGED: ConsolidationRunResult = {
  conflicts: 0,
  costUsd: 0,
  groups: 0,
  merged: 0,
  modelCalls: 0,
  promoted: 0,
  retired: 0,
  skippedReason: "unchanged",
};

const workspaceOwner = Effect.fn("memory.consolidation.owner")(function* (organizationId: string) {
  const db = yield* PrismaService;

  const owner = yield* db.member
    .findFirst({
      where: { organizationId, role: "owner", deactivated: false },
      orderBy: { createdAt: "asc" },
      select: { id: true, userId: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.map(
    owner,
    ({ id, userId }): MemorySubject => ({ memberId: id, orgId: organizationId, userId }),
  );
});

const applyMerge = Effect.fn("memory.consolidation.merge")(function* ({
  canonicalText,
  group,
  now,
  organizationId,
}: ApplyMergeOptions) {
  const agentMemory = yield* AgentMemory;

  const canonical = canonicalMemory({ canonicalText, group, now });
  const { canonicalId, supersededIds } = yield* agentMemory.consolidate.group({
    canonical,
    organizationId,
    scope: group.scope,
    supersedesIds: group.memories.map(({ id }) => id),
  });

  return {
    canonicalId,
    promoted: canonical.salience !== highestSalience(group.memories),
    scope: group.scope,
    supersededIds,
  } satisfies AppliedMerge;
});

const runConsolidation = Effect.fn("memory.consolidation.run")(function* ({
  now,
  organizationId,
  since,
}: RunConsolidationOptions) {
  const agentMemory = yield* AgentMemory;
  const memoryScheduling = yield* MemoryScheduling;
  const searchSync = yield* SearchSyncScheduler;

  const capUsd = yield* MEMORY_CONSOLIDATION_COST_CAP_USD;
  const candidates = yield* gatherConsolidationGroups({
    maxGroups: MEMORY_CONSOLIDATION_MAX_GROUPS,
    organizationId,
    since,
  });
  const verdicts = yield* consolidationVerdicts({
    capUsd,
    groups: candidates.map(consolidationPromptGroup),
  });
  const byGroupId = HashMap.fromIterable(
    candidates.map((group) => [group.groupId, group] as const),
  );
  const merges = pipe(
    verdicts.verdicts,
    Array.filterMap((verdict) =>
      verdict.verdict === "merge"
        ? pipe(
            Option.fromNullable(verdict.canonicalText),
            Option.filter((text) => text.trim().length > 0),
            Option.flatMap((canonicalText) =>
              pipe(
                HashMap.get(byGroupId, verdict.groupId),
                Option.map((group) => ({ canonicalText, group })),
              ),
            ),
          )
        : Option.none<{ canonicalText: string; group: ConsolidationCandidateGroup }>(),
    ),
  );
  const applied = yield* Effect.forEach(
    merges,
    ({ canonicalText, group }) => applyMerge({ canonicalText, group, now, organizationId }),
    { concurrency: 1 },
  );
  const touchedScopes = pipe(
    applied,
    Array.map(({ scope }) => scope),
    Array.dedupeWith((left, right) => scopeKey(left) === scopeKey(right)),
  );
  const retired = yield* Effect.forEach(
    touchedScopes,
    (scope) =>
      agentMemory.consolidate.retire({
        keepHops: MEMORY_CONSOLIDATION_KEEP_HOPS,
        organizationId,
        scope,
      }),
    { concurrency: 1 },
  ).pipe(Effect.map(Array.flatten));
  const syncIds = Array.dedupe([
    ...applied.flatMap(({ canonicalId, supersededIds }) => [canonicalId, ...supersededIds]),
    ...retired,
  ]);
  const conflicted = pipe(
    verdicts.verdicts,
    Array.filterMap(({ conflict, groupId }) =>
      conflict ? HashMap.get(byGroupId, groupId) : Option.none<ConsolidationCandidateGroup>(),
    ),
  );

  yield* recordConflictInitiations({ groups: conflicted, now, organizationId });
  yield* Effect.forEach(syncIds, (memoryId) => searchSync.scheduleMemorySync(memoryId), {
    concurrency: 1,
    discard: true,
  });
  yield* Effect.forEach(
    touchedScopes,
    (scope) =>
      memoryScheduling.scheduleProfileRefresh({ organizationId, scopeKey: scopeKey(scope) }),
    { concurrency: 1, discard: true },
  );
  yield* agentMemory.workspace.markConsolidated({ at: now, organizationId });

  return {
    conflicts: conflicted.length,
    costUsd: verdicts.costUsd,
    groups: candidates.length,
    merged: applied.length,
    modelCalls: verdicts.modelCalls,
    promoted: pipe(
      applied,
      Array.filter(({ promoted }) => promoted),
    ).length,
    retired: retired.length,
    skippedReason: null,
  } satisfies ConsolidationRunResult;
});

export const consolidateOrganization = Effect.fn("memory.consolidation.organization")(function* ({
  now,
  organizationId,
}: ConsolidateOrganizationOptions) {
  const agentMemory = yield* AgentMemory;
  const analytics = yield* AnalyticsService;
  const searchSync = yield* SearchSyncScheduler;

  const startedAt = yield* Clock.currentTimeMillis;
  const linked = yield* agentMemory.entities.linkMembers({ organizationId });

  yield* Effect.forEach(linked.memoryIds, (memoryId) => searchSync.scheduleMemorySync(memoryId), {
    concurrency: 4,
    discard: true,
  });

  const since = yield* agentMemory.workspace
    .state(organizationId)
    .pipe(Effect.map(Option.getOrElse(() => CONSOLIDATION_EPOCH)));
  const changed = yield* agentMemory.workspace.changedSince({ organizationId, since });
  const result = yield* Effect.if(changed, {
    onTrue: () => runConsolidation({ now, organizationId, since }),
    onFalse: () => Effect.succeed(NOTHING_CHANGED),
  });
  const finishedAt = yield* Clock.currentTimeMillis;
  const owner = yield* workspaceOwner(organizationId);

  yield* Effect.annotateCurrentSpan({
    "memory.consolidation.linked_entities": linked.linked,
    "memory.consolidation.groups": result.groups,
    "memory.consolidation.merged": result.merged,
    "memory.consolidation.retired": result.retired,
    "memory.consolidation.skipped_reason": result.skippedReason ?? undefined,
  });
  yield* pipe(
    owner,
    Option.match({
      onNone: () => Effect.void,
      onSome: (subject) =>
        analytics.forSubject(subject).capture("agent_memory_consolidated", {
          $insert_id: `memory-consolidation-${organizationId}-${now.toISOString()}`,
          conflicts: result.conflicts,
          cost_usd: result.costUsd,
          duration_ms: finishedAt - startedAt,
          groups: result.groups,
          merged: result.merged,
          model_calls: result.modelCalls,
          promoted: result.promoted,
          retired: result.retired,
          skipped_reason: result.skippedReason ?? undefined,
        }),
    }),
  );
  yield* refreshWorkspaceKnowHow({ now, organizationId });

  return result;
});
