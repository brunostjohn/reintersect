import type { MemoryScopeMember } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import {
  memoryGenerationRoute,
  memoryOpenRouterFallback,
  resolveSubscriptionRoute,
  subscriptionRoutingEnabled,
} from "#memory/route";

const PROFILE_MEMBER_SELECT = {
  deactivated: true,
  userId: true,
} satisfies Prisma.MemberSelect;

const PROFILE_PROVIDER_SELECT = {
  modelProvider: true,
} satisfies Prisma.MemberAgentConversationSelect;

export interface ResolveMemberProfileRouteOptions {
  readonly scope: MemoryScopeMember;
}

export const resolveMemberProfileRoute = Effect.fn("memory.profileRoute.member")(
  function* ({ scope }: ResolveMemberProfileRouteOptions) {
    const db = yield* PrismaService;
    const routingEnabled = yield* subscriptionRoutingEnabled;

    if (!routingEnabled) return memoryOpenRouterFallback("routing_disabled");

    const member = yield* db.member
      .findUnique({ where: { id: scope.memberId }, select: PROFILE_MEMBER_SELECT })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(member) || member.value.deactivated)
      return memoryOpenRouterFallback("member_deactivated");

    const personalPlanUse = yield* db.memberAgentConversation
      .findFirst({
        where: { memberId: scope.memberId, modelProvider: { not: null } },
        orderBy: { updatedAt: "desc" },
        select: PROFILE_PROVIDER_SELECT,
      })
      .pipe(
        Effect.map(Option.fromNullable),
        Effect.map(Option.flatMapNullable((conversation) => conversation.modelProvider)),
      );

    if (Option.isNone(personalPlanUse)) return memoryOpenRouterFallback("no_trigger");

    return yield* resolveSubscriptionRoute({
      turnModelId: undefined,
      turnProvider: undefined,
      userId: member.value.userId,
    });
  },
  (effect, { scope }) =>
    effect.pipe(
      Effect.catchTag("PrismaConnectionError", (error) =>
        Effect.logWarning("The memory profile route could not read the member", {
          memberId: scope.memberId,
          message: error.message,
        }).pipe(Effect.as(memoryOpenRouterFallback("unclassified"))),
      ),
      Effect.map(memoryGenerationRoute),
    ),
);
