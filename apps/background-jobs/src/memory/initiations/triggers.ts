import type { AgentInitiationTrigger } from "@reintersect/effect/services";
import type {
  ConsolidationCandidate,
  ConsolidationCandidateGroup,
} from "#memory/consolidation/types";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Duration, Effect, HashSet, Option, Order, pipe, Schema } from "effect";
import { logMemoryExtrasOff, memoryExtrasEnabled } from "#memory/extrasFlag";
import {
  AGENT_INITIATIONS_WEEKENDS_ENABLED,
  COMMITMENT_DUE_WINDOW,
  CORE_FACT_EXPIRY_WINDOW,
  isWeekend,
  memberDay,
  nextMorningDay,
} from "#memory/initiations/limits";

const INITIATION_CANDIDATE_ROW_LIMIT = 500;

const CONFLICT_SCOPE_KINDS: ReadonlyArray<string> = ["circle", "workspace"];

const CONFLICT_MEMORY_COUNT = 2;

export interface InitiationCandidate {
  readonly dayLocal: string;
  readonly memberId: string;
  readonly memoryIds: ReadonlyArray<string>;
  readonly trigger: AgentInitiationTrigger;
}

interface CandidateMember {
  readonly id: string;
  readonly timeZone: string | null;
}

interface DueCommitment {
  readonly aboutMemberId: string | null;
  readonly dueAt: Date | null;
  readonly id: string;
  readonly memberId: string | null;
}

interface ExpiringFact {
  readonly id: string;
  readonly memberId: string | null;
}

interface MemberCandidateOptions {
  readonly commitments: ReadonlyArray<DueCommitment>;
  readonly expiring: ReadonlyArray<ExpiringFact>;
  readonly member: CandidateMember;
  readonly now: Date;
  readonly weekendsEnabled: boolean;
}

const memberCandidate = ({
  commitments,
  expiring,
  member,
  now,
  weekendsEnabled,
}: MemberCandidateOptions) => {
  const dayLocal = memberDay({ now, timeZone: member.timeZone });

  if (isWeekend(dayLocal) && !weekendsEnabled) return Option.none<InitiationCandidate>();

  const dueToday = Array.findFirst(
    commitments,
    ({ aboutMemberId, dueAt, memberId }) =>
      (memberId === member.id || aboutMemberId === member.id) &&
      dueAt !== null &&
      memberDay({ now: dueAt, timeZone: member.timeZone }) === dayLocal,
  );
  const expiringSoon = Array.findFirst(expiring, ({ memberId }) => memberId === member.id);

  return pipe(
    dueToday,
    Option.map(
      ({ id }): InitiationCandidate => ({
        dayLocal,
        memberId: member.id,
        memoryIds: [id],
        trigger: "commitment_due",
      }),
    ),
    Option.orElse(() =>
      Option.map(
        expiringSoon,
        ({ id }): InitiationCandidate => ({
          dayLocal,
          memberId: member.id,
          memoryIds: [id],
          trigger: "core_fact_expiring",
        }),
      ),
    ),
  );
};

export interface InitiationCandidatesOptions {
  readonly members: ReadonlyArray<CandidateMember>;
  readonly now: Date;
  readonly organizationId: string;
}

export const initiationCandidates = Effect.fn("memory.initiations.candidates")(function* ({
  members,
  now,
  organizationId,
}: InitiationCandidatesOptions) {
  const db = yield* PrismaService;

  if (members.length === 0) return Array.empty<InitiationCandidate>();

  const weekendsEnabled = yield* AGENT_INITIATIONS_WEEKENDS_ENABLED;
  const memberIds = Array.map(members, ({ id }) => id);
  const dueWindow = Duration.toMillis(COMMITMENT_DUE_WINDOW);
  const commitments = yield* db.agentMemory.findMany({
    orderBy: { dueAt: "asc" },
    select: { aboutMemberId: true, dueAt: true, id: true, memberId: true },
    take: INITIATION_CANDIDATE_ROW_LIMIT,
    where: {
      organizationId,
      kind: "commitment",
      keptAt: null,
      OR: [
        { scopeKind: "member", memberId: { in: memberIds } },
        { scopeKind: { in: ["circle", "workspace"] }, aboutMemberId: { in: memberIds } },
      ],
      dueAt: {
        gte: new Date(now.getTime() - dueWindow),
        lte: new Date(now.getTime() + dueWindow),
      },
      ...AGENT_MEMORY_CURRENT_WHERE,
    },
  });
  const expiring = yield* db.agentMemory.findMany({
    orderBy: { validUntil: "asc" },
    select: { id: true, memberId: true },
    take: INITIATION_CANDIDATE_ROW_LIMIT,
    where: {
      organizationId,
      scopeKind: "member",
      salience: "core",
      memberId: { in: memberIds },
      validUntil: {
        gte: now,
        lte: new Date(now.getTime() + Duration.toMillis(CORE_FACT_EXPIRY_WINDOW)),
      },
      ...AGENT_MEMORY_CURRENT_WHERE,
    },
  });

  return pipe(
    members,
    Array.filterMap((member) =>
      memberCandidate({ commitments, expiring, member, now, weekendsEnabled }),
    ),
  );
});

const recordedAtOrder = Order.mapInput(
  Order.Date,
  ({ createdAt }: ConsolidationCandidate) => createdAt,
);

const sameSubject = (left: ConsolidationCandidate, right: ConsolidationCandidate) =>
  left.aboutMemberId === right.aboutMemberId;

const conflictMemories = (group: ConsolidationCandidateGroup) =>
  pipe(
    group.memories,
    Array.filter(({ aboutMemberId }) => aboutMemberId !== null),
    Array.sort(recordedAtOrder),
    Array.dedupeWith(sameSubject),
    Array.take(CONFLICT_MEMORY_COUNT),
    Option.liftPredicate((memories) => memories.length === CONFLICT_MEMORY_COUNT),
  );

const ImportedOnlyRows = Schema.Array(Schema.Struct({ memoryId: Schema.String }));

const importedOnlyMemoryIds = Effect.fn("memory.initiations.importedOnly")(function* (
  memoryIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const rows = yield* db
    .$queryRaw(
      Prisma.sql`
        WITH "sources" AS (
          SELECT p."memoryId",
            (
              (p."replyId" IS NOT NULL AND EXISTS (
                SELECT 1 FROM "ChatArchiveMessage" a WHERE a."commentId" = p."replyId"
              ))
              OR (p."replyId" IS NULL AND p."sourceKind" = 'post' AND (
                EXISTS (SELECT 1 FROM "ChatArchiveMessage" a WHERE a."postId" = p."postId")
                OR EXISTS (SELECT 1 FROM "ChatImportChannel" c WHERE c."foldedPostId" = p."postId")
              ))
              OR (p."sourceKind" = 'connector' AND EXISTS (
                SELECT 1 FROM "ChatArchiveMessage" a WHERE a."id" = p."eventId"
              ))
              OR (p."memberChatMessageId" IS NOT NULL AND EXISTS (
                SELECT 1 FROM "ChatImportDirectMessage" d
                WHERE d."materializedMessageId" = p."memberChatMessageId"
              ))
            ) AS "imported"
          FROM "AgentMemoryProvenance" p
          WHERE p."memoryId" = ANY(${memoryIds}::text[])
        )
        SELECT "memoryId" FROM "sources" GROUP BY "memoryId" HAVING bool_and("imported")
      `,
    )
    .pipe(Effect.flatMap((raw) => Schema.decodeUnknown(ImportedOnlyRows)(raw).pipe(Effect.orDie)));

  return HashSet.fromIterable(Array.map(rows, ({ memoryId }) => memoryId));
});

export interface RecordConflictInitiationsOptions {
  readonly groups: ReadonlyArray<ConsolidationCandidateGroup>;
  readonly now: Date;
  readonly organizationId: string;
}

export const recordConflictInitiations = Effect.fn("memory.initiations.conflicts")(function* ({
  groups,
  now,
  organizationId,
}: RecordConflictInitiationsOptions) {
  const db = yield* PrismaService;

  const candidates = pipe(
    groups,
    Array.filter(({ scope }) => CONFLICT_SCOPE_KINDS.includes(scope.kind)),
    Array.filterMap(conflictMemories),
  );

  if (candidates.length === 0) return;

  const importedOnly = yield* importedOnlyMemoryIds(
    Array.map(Array.flatten(candidates), ({ id }) => id),
  );
  const conflicts = Array.filter(
    candidates,
    (memories) => !Array.every(memories, ({ id }) => HashSet.has(importedOnly, id)),
  );

  yield* Effect.annotateCurrentSpan({
    "memory.initiations.conflicts": candidates.length,
    "memory.initiations.imported_conflicts": candidates.length - conflicts.length,
  });

  if (conflicts.length === 0) return;

  const extrasEnabled = yield* memoryExtrasEnabled({ organizationId });

  if (!extrasEnabled) {
    return yield* logMemoryExtrasOff({ job: "consolidate-agent-memory", organizationId });
  }

  const subjects = pipe(
    conflicts,
    Array.flatten,
    Array.filterMap(({ aboutMemberId }) => Option.fromNullable(aboutMemberId)),
    Array.dedupe,
  );
  const members = yield* db.member.findMany({
    select: { id: true, timeZone: true },
    where: {
      organizationId,
      deactivated: false,
      agentInitiationsEnabled: true,
      id: { in: subjects },
    },
  });
  const rows = pipe(
    members,
    Array.filterMap((member) =>
      pipe(
        Array.findFirst(conflicts, (memories) =>
          memories.some(({ aboutMemberId }) => aboutMemberId === member.id),
        ),
        Option.map((memories) => ({
          organizationId,
          memberId: member.id,
          dayLocal: nextMorningDay({ now, timeZone: member.timeZone }),
          trigger: "work_fact_conflict" as const,
          status: "pending" as const,
          memoryIds: memories.map(({ id }) => id),
        })),
      ),
    ),
  );

  yield* db.memberAgentInitiation
    .createMany({ data: rows, skipDuplicates: true })
    .pipe(Effect.when(() => rows.length > 0));
});
