import type { MemoryScope } from "@reintersect/agent-memory";
import { bumpScopeRevisions, memoryRowScope, normalizeEntityName } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Console, Effect, HashMap, Number, Option, Record } from "effect";

const SUBJECT_MEMORY_KINDS = ["knowledge", "decision", "work_state"] as const;

const SUBJECT_SCOPE_KINDS = ["circle", "workspace"] as const;

export interface MemorySubjectCandidate {
  readonly memoryId: string;
  readonly memberId: string;
  readonly name: string;
  readonly scope: MemoryScope;
}

export interface MemorySubjectPlan {
  readonly candidates: ReadonlyArray<MemorySubjectCandidate>;
  readonly noPerson: number;
  readonly ambiguous: number;
  readonly scanned: number;
}

interface PersonEntityRow {
  readonly name: string;
  readonly normalizedName: string;
  readonly memberId: string | null;
}

interface MemoryRow {
  readonly id: string;
  readonly organizationId: string;
  readonly scopeKey: string;
  readonly repositoryFullName: string | null;
  readonly entities: ReadonlyArray<PersonEntityRow>;
}

type MembersByName = HashMap.HashMap<string, ReadonlyArray<string>>;

const membersByName = (
  members: ReadonlyArray<{ readonly id: string; readonly user: { readonly name: string } }>,
): MembersByName =>
  Array.reduce(members, HashMap.empty<string, ReadonlyArray<string>>(), (map, member) => {
    const name = normalizeEntityName(member.user.name);

    return name.length === 0
      ? map
      : HashMap.modifyAt(map, name, (ids) =>
          Option.some([...Option.getOrElse(ids, () => Array.empty<string>()), member.id]),
        );
  });

const memberIdsFor = (entity: PersonEntityRow, members: MembersByName) =>
  entity.memberId === null
    ? Option.getOrElse(HashMap.get(members, entity.normalizedName), () => Array.empty<string>())
    : [entity.memberId];

const resolveMemory = (row: MemoryRow, members: MembersByName) => {
  const [entity] = row.entities;

  if (row.entities.length !== 1 || entity === undefined) {
    return {
      verdict: row.entities.length === 0 ? ("no_person" as const) : ("ambiguous" as const),
      candidate: Option.none<MemorySubjectCandidate>(),
    };
  }

  const memberIds = memberIdsFor(entity, members);
  const [memberId] = memberIds;

  if (memberIds.length !== 1 || memberId === undefined) {
    return {
      verdict: memberIds.length === 0 ? ("no_person" as const) : ("ambiguous" as const),
      candidate: Option.none<MemorySubjectCandidate>(),
    };
  }

  return {
    verdict: "subject" as const,
    candidate: Option.map(
      memoryRowScope(row),
      (scope): MemorySubjectCandidate => ({
        memoryId: row.id,
        memberId,
        name: entity.name,
        scope,
      }),
    ),
  };
};

export const planMemorySubjects = Effect.fn("memorySubjectsBackfill.plan")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const [members, memories] = yield* Effect.all(
    [
      db.member.findMany({
        where: { organizationId, deactivated: false },
        select: { id: true, user: { select: { name: true } } },
      }),
      db.agentMemory.findMany({
        where: {
          ...AGENT_MEMORY_CURRENT_WHERE,
          organizationId,
          scopeKind: { in: [...SUBJECT_SCOPE_KINDS] },
          kind: { in: [...SUBJECT_MEMORY_KINDS] },
          aboutMemberId: null,
        },
        select: {
          id: true,
          organizationId: true,
          scopeKey: true,
          repositoryFullName: true,
          entities: {
            where: { type: "person" },
            select: { name: true, normalizedName: true, memberId: true },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
    ],
    { concurrency: "unbounded" },
  );
  const directory = membersByName(members);
  const resolved = Array.map(memories, (row) => resolveMemory(row, directory));

  return {
    candidates: Array.filterMap(resolved, ({ candidate }) => candidate),
    noPerson: Array.filter(resolved, ({ verdict }) => verdict === "no_person").length,
    ambiguous: Array.filter(resolved, ({ verdict }) => verdict === "ambiguous").length,
    scanned: memories.length,
  } satisfies MemorySubjectPlan;
});

export const applyMemorySubjects = Effect.fn("memorySubjectsBackfill.apply")(function* ({
  candidates,
  organizationId,
}: {
  readonly candidates: ReadonlyArray<MemorySubjectCandidate>;
  readonly organizationId: string;
}) {
  const db = yield* PrismaService;

  const byMember = Array.groupBy(candidates, ({ memberId }) => memberId);
  const counts = yield* Effect.forEach(
    Record.toEntries(byMember),
    ([memberId, entries]) =>
      db.agentMemory
        .updateMany({
          where: {
            id: { in: Array.map(entries, ({ memoryId }) => memoryId) },
            organizationId,
            aboutMemberId: null,
          },
          data: { aboutMemberId: memberId },
        })
        .pipe(Effect.map(({ count }) => count)),
    { concurrency: 1 },
  );

  yield* bumpScopeRevisions(Array.map(candidates, ({ scope }) => scope));

  return Array.reduce(counts, 0, Number.sum);
});

export interface BackfillMemorySubjectsOptions {
  readonly apply: boolean;
  readonly slug: string;
}

export const backfillMemorySubjects = Effect.fn("memorySubjectsBackfill.run")(function* ({
  apply,
  slug,
}: BackfillMemorySubjectsOptions) {
  const db = yield* PrismaService;

  const organization = yield* db.organization
    .findFirst({ where: { slug }, select: { id: true, name: true } })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(organization)) {
    yield* Console.log(`No workspace has the slug "${slug}", nothing was inspected.`);

    return { updated: 0, candidates: 0, noPerson: 0, ambiguous: 0, scanned: 0 };
  }

  const { id: organizationId, name } = organization.value;
  const plan = yield* planMemorySubjects(organizationId);

  yield* Console.log(
    `${name}: ${plan.scanned} circle and workspace memory row(s) without a subject.`,
  );
  yield* Effect.forEach(
    plan.candidates,
    ({ memoryId, memberId, name: person, scope }) =>
      Console.log(`  ${memoryId} -> ${person} (${memberId}) in ${scope.kind} scope`),
    { discard: true },
  );
  yield* Console.log(
    `  ${plan.candidates.length} name exactly one member, ${plan.noPerson} name nobody the workspace knows, ${plan.ambiguous} are ambiguous and are left alone.`,
  );

  const updated =
    apply && Array.isNonEmptyReadonlyArray(plan.candidates)
      ? yield* applyMemorySubjects({ candidates: plan.candidates, organizationId })
      : 0;

  yield* Console.log(
    apply
      ? `Applied ${updated} subject(s). The memories search index carries no subject, so nothing is reindexed.`
      : "Dry run, nothing was written. Pass --apply to write.",
  );

  return {
    updated,
    candidates: plan.candidates.length,
    noPerson: plan.noPerson,
    ambiguous: plan.ambiguous,
    scanned: plan.scanned,
  };
});
