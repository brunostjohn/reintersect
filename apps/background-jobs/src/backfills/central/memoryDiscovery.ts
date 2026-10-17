import type { AgentMemoryParameters } from "./memory";
import type { BackfillTarget, DiscoverBackfillOptions } from "./types";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { memoryEnabled } from "#memory/flag";
import { memoryOwner } from "#memory/memoryOwner";

const MEMORY_DISCOVERY_PAGE = 50;

interface DiscoverMemoryOptions extends Omit<DiscoverBackfillOptions, "parameters"> {
  readonly parameters: AgentMemoryParameters;
}

interface TargetOptions {
  readonly kind: string;
  readonly id: string;
  readonly organizationId: string;
  readonly userId?: string;
  readonly skipReason?: string;
  readonly postId?: string;
}

const targetFor = Effect.fn("backfill.memory.target")(function* (options: TargetOptions) {
  const enabled =
    options.skipReason === undefined
      ? yield* memoryEnabled({ organizationId: options.organizationId, userId: options.userId })
      : false;
  const skipReason = options.skipReason ?? (enabled ? undefined : "feature_disabled");

  return {
    kind: options.kind,
    id: options.id,
    workspaceIds: [options.organizationId],
    attributes: {
      ...(skipReason === undefined ? {} : { skipReason }),
      ...(options.postId === undefined ? {} : { postId: options.postId }),
    },
  } satisfies BackfillTarget;
});

export const discoverAgentMemory = Effect.fn("backfill.memory.discover")(function* ({
  scope,
  cutoff,
  parameters,
  cursor,
}: DiscoverMemoryOptions) {
  const db = yield* PrismaService;

  const phase = cursor?.phase ?? 0;
  const after = cursor?.after;
  const organizationId = scope.kind === "all" ? undefined : { in: [...scope.workspaceIds] };
  const pagination = {
    where: {
      createdAt: { lte: cutoff },
      ...(after === undefined || after === null ? {} : { id: { gt: after } }),
    },
    orderBy: { id: "asc" as const },
    take: MEMORY_DISCOVERY_PAGE,
  };
  const items = yield* Effect.gen(function* () {
    if (phase === 0) {
      const decisions = yield* db.teamMessageBoardPostDecision.findMany({
        ...pagination,
        where: {
          ...pagination.where,
          currentForPost: { isNot: null },
          post: { team: { orgId: organizationId } },
        },
        select: {
          id: true,
          postId: true,
          resolvedBy: { select: { userId: true } },
          post: { select: { team: { select: { orgId: true } } } },
        },
      });

      return yield* Effect.forEach(decisions, (decision) =>
        targetFor({
          kind: "decision",
          id: decision.id,
          postId: decision.postId,
          organizationId: decision.post.team.orgId,
          userId: decision.resolvedBy?.userId,
        }),
      );
    }
    if (phase === 1) {
      const conversations = yield* db.memberAgentConversation.findMany({
        ...pagination,
        where: {
          ...pagination.where,
          organizationId,
          deletedAt: null,
          parentId: null,
          OR: [
            { state: { is: { messageCount: { gt: 1 } } } },
            { state: { is: null }, legacyMessageCount: { gt: 1 } },
          ],
        },
        select: {
          id: true,
          organizationId: true,
          member: { select: { userId: true, deactivated: true } },
        },
      });

      return yield* Effect.forEach(conversations, (conversation) =>
        targetFor({
          kind: "conversation",
          id: conversation.id,
          organizationId: conversation.organizationId,
          userId: conversation.member.userId,
          skipReason: conversation.member.deactivated ? "owner_deactivated" : undefined,
        }),
      );
    }
    if (!parameters.includePosts || phase !== 2) return [];

    const posts = yield* db.teamMessageBoardPost.findMany({
      ...pagination,
      where: { ...pagination.where, team: { orgId: organizationId } },
      select: {
        id: true,
        appStreamId: true,
        promotedAt: true,
        engagedAt: true,
        author: { select: ACTOR_IDENTITY_SELECT },
        promotedByMember: { select: { id: true, userId: true } },
        appStream: { select: { createdByMember: { select: { id: true, userId: true } } } },
        team: { select: { orgId: true } },
      },
    });

    return yield* Effect.forEach(posts, (post) =>
      targetFor({
        kind: "post",
        id: post.id,
        organizationId: post.team.orgId,
        userId: Option.getOrUndefined(Option.map(memoryOwner(post), ({ userId }) => userId)),
        skipReason:
          post.appStreamId !== null && post.promotedAt === null && post.engagedAt === null
            ? "unengaged_app_conversation"
            : undefined,
      }),
    );
  });
  const last = Array.last(items);
  const lastPhase = parameters.includePosts ? 2 : 1;

  if (items.length === MEMORY_DISCOVERY_PAGE && Option.isSome(last)) {
    return { items, nextCursor: { phase, after: last.value.id } };
  }

  return { items, nextCursor: phase < lastPhase ? { phase: phase + 1, after: null } : null };
});
