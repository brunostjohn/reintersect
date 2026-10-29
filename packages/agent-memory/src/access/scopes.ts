import type { Prisma } from "@reintersect/database";
import type { MemoryScope, MemorySubject } from "#schema/index";
import { PrismaService } from "@reintersect/database";
import { arrayIf } from "@reintersect/effect/utils";
import { Effect, Array as EffectArray, HashMap, HashSet, Option, pipe } from "effect";
import { MemoryRepositoryAccess } from "./repositoryAccess";

export interface AllowedScopesForConversationOptions {
  readonly conversationId: string;
  readonly extraRepositoryIds?: ReadonlyArray<string>;
  readonly subject: MemorySubject;
}

const CONVERSATION_SCOPE_SELECT = {
  memberId: true,
  organizationId: true,
  hasMultipleParticipants: true,
  sharedWithMembers: { select: { memberId: true } },
  sharedWithCircles: { select: { teamId: true } },
  codingSandbox: {
    select: {
      repositories: {
        select: { githubRepositoryId: true, owner: true, name: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
      },
    },
  },
} satisfies Prisma.MemberAgentConversationSelect;

const circleScope = (organizationId: string, teamId: string) =>
  ({ kind: "circle", organizationId, teamId }) satisfies MemoryScope;

const workspaceScope = (organizationId: string) =>
  ({ kind: "workspace", organizationId }) satisfies MemoryScope;

const memberScope = (organizationId: string, memberId: string) =>
  ({ kind: "member", organizationId, memberId }) satisfies MemoryScope;

export const allowedScopesForConversation = Effect.fn("agentMemory.allowedScopesForConversation")(
  function* ({
    conversationId,
    extraRepositoryIds = [],
    subject,
  }: AllowedScopesForConversationOptions) {
    const db = yield* PrismaService;
    const repositoryAccess = yield* MemoryRepositoryAccess;

    const found = yield* db.memberAgentConversation
      .findUnique({ where: { id: conversationId }, select: CONVERSATION_SCOPE_SELECT })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(found)) return EffectArray.empty<MemoryScope>();

    const conversation = found.value;

    if (conversation.organizationId !== subject.orgId) return EffectArray.empty<MemoryScope>();

    const sharedCircleIds = EffectArray.dedupe(
      conversation.sharedWithCircles.map(({ teamId }) => teamId),
    );
    const sharedWithCircles = EffectArray.isNonEmptyReadonlyArray(sharedCircleIds);
    const activeTeamMember = {
      disabled: false,
      member: { deactivated: false, organizationId: conversation.organizationId },
      team: { orgId: conversation.organizationId },
    } satisfies Prisma.TeamMemberWhereInput;
    const circleReaders = yield* Effect.if(sharedWithCircles, {
      onTrue: () =>
        db.teamMember.findMany({
          where: { ...activeTeamMember, teamId: { in: sharedCircleIds } },
          select: { memberId: true },
        }),
      onFalse: () => Effect.succeed([]),
    });
    const readerIds = pipe(
      [
        conversation.memberId,
        ...conversation.sharedWithMembers.map(({ memberId }) => memberId),
        ...EffectArray.map(circleReaders, ({ memberId }) => memberId),
        subject.memberId,
      ],
      EffectArray.dedupe,
    );
    const activeReaders = yield* db.member.findMany({
      where: {
        id: { in: readerIds },
        organizationId: conversation.organizationId,
        deactivated: false,
      },
      select: { id: true },
    });

    if (!activeReaders.some(({ id }) => id === subject.memberId))
      return EffectArray.empty<MemoryScope>();

    const coverage = yield* db.teamMember.groupBy({
      by: ["teamId"],
      where: {
        ...activeTeamMember,
        memberId: { in: activeReaders.map(({ id }) => id) },
        ...(sharedWithCircles && { teamId: { in: sharedCircleIds } }),
      },
      _count: { _all: true },
      orderBy: { teamId: "asc" },
    });
    const circleIds = pipe(
      coverage,
      EffectArray.filter(({ _count }) => _count._all === activeReaders.length),
      EffectArray.map(({ teamId }) => teamId),
    );

    const sandboxRepositories = conversation.codingSandbox?.repositories ?? [];
    const sandboxIds = HashSet.fromIterable(
      sandboxRepositories.map(({ githubRepositoryId }) => githubRepositoryId),
    );
    const fullNames = HashMap.fromIterable(
      sandboxRepositories.map(
        ({ githubRepositoryId, name, owner }) => [githubRepositoryId, `${owner}/${name}`] as const,
      ),
    );
    const requestedIds = pipe(
      [...HashSet.toValues(sandboxIds), ...extraRepositoryIds],
      EffectArray.dedupe,
    );
    const { degraded, verified } = yield* repositoryAccess.accessibleRepositoryIds({
      orgId: subject.orgId,
      repositoryIds: requestedIds,
    });
    const repositoryIds = pipe(
      requestedIds,
      EffectArray.filter((id) => (degraded ? HashSet.has(sandboxIds, id) : verified.has(id))),
    );

    const isPrivate =
      conversation.memberId === subject.memberId &&
      !conversation.hasMultipleParticipants &&
      conversation.sharedWithMembers.length === 0 &&
      conversation.sharedWithCircles.length === 0;

    return [
      ...arrayIf(isPrivate, memberScope(subject.orgId, subject.memberId)),
      ...circleIds.map((teamId) => circleScope(subject.orgId, teamId)),
      workspaceScope(subject.orgId),
      ...repositoryIds.map(
        (repositoryId): MemoryScope => ({
          kind: "repository",
          organizationId: subject.orgId,
          repositoryId,
          repositoryFullName: pipe(
            HashMap.get(fullNames, repositoryId),
            Option.getOrElse(() => null),
          ),
        }),
      ),
    ];
  },
);

export interface AllowedScopesForMemberRepository {
  readonly repositoryId: string;
  readonly repositoryFullName: string | null;
}

export interface AllowedScopesForMemberOptions {
  readonly repositories?: ReadonlyArray<AllowedScopesForMemberRepository>;
  readonly subject: MemorySubject;
}

export const allowedScopesForMember = Effect.fn("agentMemory.allowedScopesForMember")(function* ({
  repositories = [],
  subject,
}: AllowedScopesForMemberOptions) {
  const db = yield* PrismaService;
  const repositoryAccess = yield* MemoryRepositoryAccess;

  const member = yield* db.member
    .findFirst({
      where: { id: subject.memberId, organizationId: subject.orgId, deactivated: false },
      select: { teamMember: { where: { disabled: false }, select: { teamId: true } } },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(member)) return EffectArray.empty<MemoryScope>();

  const requested = EffectArray.dedupeWith(
    repositories,
    (left, right) => left.repositoryId === right.repositoryId,
  );
  const { degraded, verified } = yield* repositoryAccess.accessibleRepositoryIds({
    orgId: subject.orgId,
    repositoryIds: requested.map(({ repositoryId }) => repositoryId),
  });
  const verifiedRepositories = EffectArray.filter(
    requested,
    ({ repositoryId }) => !degraded && verified.has(repositoryId),
  );

  return [
    memberScope(subject.orgId, subject.memberId),
    ...member.value.teamMember.map(({ teamId }) => circleScope(subject.orgId, teamId)),
    workspaceScope(subject.orgId),
    ...verifiedRepositories.map(
      ({ repositoryId, repositoryFullName }): MemoryScope => ({
        kind: "repository",
        organizationId: subject.orgId,
        repositoryId,
        repositoryFullName,
      }),
    ),
  ];
});
