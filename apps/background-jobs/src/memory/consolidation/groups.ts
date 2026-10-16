import type { Prisma } from "@reintersect/database";
import type { ConsolidationCandidateGroup } from "#memory/consolidation/types";
import {
  CALL_NOTE_TAG,
  COUNTERPART_TAGS,
  duplicateGroups,
  parseScopeKey,
  scopeKey,
  withoutMemoryTags,
} from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Effect, pipe } from "effect";

export const MEMORY_CONSOLIDATION_MAX_GROUPS = 200;

const MEMORY_CONSOLIDATION_SCOPE_ROW_LIMIT = 2000;

const MEMORY_CONSOLIDATION_JACCARD = 0.5;

const UNMERGEABLE_TAGS_WHERE = withoutMemoryTags([CALL_NOTE_TAG, ...COUNTERPART_TAGS]);

export interface GatherConsolidationGroupsOptions {
  readonly maxGroups: number;
  readonly organizationId: string;
  readonly since: Date;
}

const CANDIDATE_SELECT = {
  aboutMemberId: true,
  createdAt: true,
  id: true,
  kind: true,
  salience: true,
  text: true,
  validUntil: true,
} satisfies Prisma.AgentMemorySelect;

const changedSince = (since: Date) => ({
  OR: [{ updatedAt: { gt: since } }, { supersededAt: { gt: since } }],
});

export const gatherConsolidationGroups = Effect.fn("memory.consolidation.groups")(function* ({
  maxGroups,
  organizationId,
  since,
}: GatherConsolidationGroupsOptions) {
  const db = yield* PrismaService;

  const changedScopes = yield* db.agentMemory.findMany({
    distinct: ["scopeKey"],
    orderBy: { scopeKey: "asc" },
    select: { scopeKey: true },
    where: { organizationId, ...changedSince(since) },
  });
  const scopes = pipe(
    changedScopes,
    Array.filterMap(({ scopeKey: key }) => parseScopeKey({ organizationId, scopeKey: key })),
    Array.filter(({ kind }) => kind !== "pair"),
  );

  return yield* Effect.reduce(
    scopes,
    Array.empty<ConsolidationCandidateGroup>(),
    (collected, scope) =>
      collected.length >= maxGroups
        ? Effect.succeed(collected)
        : db.agentMemory
            .findMany({
              orderBy: { createdAt: "desc" },
              select: CANDIDATE_SELECT,
              take: MEMORY_CONSOLIDATION_SCOPE_ROW_LIMIT,
              where: {
                organizationId,
                scopeKey: scopeKey(scope),
                ...AGENT_MEMORY_CURRENT_WHERE,
                ...UNMERGEABLE_TAGS_WHERE,
              },
            })
            .pipe(
              Effect.flatMap((rows) =>
                duplicateGroups({
                  maxGroups: maxGroups - collected.length,
                  rows,
                  threshold: MEMORY_CONSOLIDATION_JACCARD,
                }).pipe(
                  Effect.map((groups) =>
                    Array.appendAll(
                      collected,
                      groups.map(
                        ({ memories }, index): ConsolidationCandidateGroup => ({
                          groupId: `g${collected.length + index}`,
                          memories,
                          scope,
                        }),
                      ),
                    ),
                  ),
                ),
              ),
            ),
  );
});
