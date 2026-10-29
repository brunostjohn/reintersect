import type { MemoryScope } from "@reintersect/agent-memory";
import type { CurrentUser } from "@reintersect/effect/services";
import type { Context } from "effect";
import type { ChatReaderSet } from "#ai/tools/audience";
import { type Prisma, PrismaService } from "@reintersect/database";
import { agentChatStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Match, Option, pipe } from "effect";
import { callerChatReaders } from "#ai/tools/audience";
import { withSafeToolFailure } from "#ai/tools/lib";
import { MEMORY_POLICY_GUIDANCE, memoryPolicyFailure } from "#ai/tools/memoryLib";
import { filterCovered, Readers, readersOfAudience } from "#stories/access/index";

const activeTeamMemberWhere = (organizationId: string) =>
  ({
    disabled: false,
    member: { deactivated: false, organizationId },
    team: { orgId: organizationId },
  }) satisfies Prisma.TeamMemberWhereInput;

export interface LoadChatReadersOptions {
  readonly conversationId: string;
  readonly user: Context.Tag.Service<typeof CurrentUser>;
}

export const loadChatReaders = Effect.fn("ai.chatReaders.load")(function* ({
  conversationId,
  user,
}: LoadChatReadersOptions) {
  const db = yield* PrismaService;

  const readers = yield* readersOfAudience({
    organizationId: user.orgId,
    audience: StoryAudience.Gated({ gate: agentChatStoryGate(conversationId) }),
  });
  const current = Readers.$match(readers, {
    AllActiveMembers: () => Array.empty<string>(),
    Members: (members) => Array.fromIterable(members.memberIds),
  });
  const closed = {
    conversationId,
    organizationId: user.orgId,
    memberIds: [user.memberId],
    circleIds: [],
  } satisfies ChatReaderSet;

  if (!Array.isNonEmptyReadonlyArray(current)) return closed;

  const memberIds = Array.dedupe([...current, user.memberId]);
  const coverage = yield* db.teamMember.groupBy({
    by: ["teamId"],
    where: { ...activeTeamMemberWhere(user.orgId), memberId: { in: memberIds } },
    _count: { _all: true },
    orderBy: { teamId: "asc" },
  });
  const circleIds = pipe(
    coverage,
    Array.filter(({ _count }) => _count._all === memberIds.length),
    Array.map(({ teamId }) => teamId),
  );

  yield* Effect.annotateCurrentSpan({
    "chat_readers.member_count": memberIds.length,
    "chat_readers.circle_count": circleIds.length,
  });

  return { ...closed, memberIds, circleIds } satisfies ChatReaderSet;
});

export interface AgentChatsEveryReaderReadsOptions {
  readonly chat: ChatReaderSet;
  readonly conversationIds: ReadonlyArray<string>;
}

export const agentChatsEveryReaderReads = Effect.fn("ai.chatReaders.agentChats")(function* ({
  chat,
  conversationIds,
}: AgentChatsEveryReaderReadsOptions) {
  const ids = Array.dedupe(conversationIds);

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashSet.empty<string>();

  const covered = yield* filterCovered({
    organizationId: chat.organizationId,
    audience: StoryAudience.Gated({ gate: agentChatStoryGate(chat.conversationId) }),
    gates: Array.map(ids, (id) => Option.some(agentChatStoryGate(id))),
  });
  const coveredGates = HashSet.fromIterable(Array.getSomes(covered));

  return HashSet.fromIterable(
    Array.filter(ids, (id) => HashSet.has(coveredGates, agentChatStoryGate(id))),
  );
});

export interface ScopeWithinChatReadersOptions {
  readonly chat: ChatReaderSet;
  readonly scope: MemoryScope;
}

export const scopeWithinChatReaders = Effect.fn("ai.chatReaders.scopeWithin")(function* ({
  chat,
  scope,
}: ScopeWithinChatReadersOptions) {
  const db = yield* PrismaService;

  const readers = [...chat.memberIds];
  const outsider = {
    organizationId: chat.organizationId,
    deactivated: false,
    id: { notIn: readers },
  } satisfies Prisma.MemberWhereInput;
  const outsiders = yield* Match.value(scope).pipe(
    Match.discriminatorsExhaustive("kind")({
      member: ({ memberId }) => Effect.succeed(Array.contains(readers, memberId) ? 0 : 1),
      pair: ({ memberAId, memberBId }) =>
        Effect.succeed(
          Array.every([memberAId, memberBId], (memberId) => Array.contains(readers, memberId))
            ? 0
            : 1,
        ),
      circle: ({ teamId }) =>
        db.member.count({
          where: { ...outsider, teamMember: { some: { teamId, disabled: false } } },
        }),
      workspace: () => db.member.count({ where: outsider }),
      repository: () => db.member.count({ where: outsider }),
    }),
  );

  return outsiders === 0;
});

export const requireWithinChatReaders = Effect.fn("ai.chatReaders.requireWithin")(function* (
  scope: MemoryScope,
) {
  const readers = yield* callerChatReaders;

  if (Option.isNone(readers)) return;

  const within = yield* withSafeToolFailure(scopeWithinChatReaders({ chat: readers.value, scope }));

  if (!within) return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.widerThanSharedChat);
});
