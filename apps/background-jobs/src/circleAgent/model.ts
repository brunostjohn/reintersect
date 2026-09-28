import type { ModelProvider } from "@reintersect/database";
import type { CircleAgentModelUnavailableReason } from "./loopTypes";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { resolveSubscriptionRoute } from "#memory/route";
import { CircleAgentModelUnavailableError } from "./loopTypes";

export interface CircleAgentModelGapOptions {
  readonly userId: string;
  readonly provider: ModelProvider | undefined;
}

export const circleAgentModelGap = Effect.fn("circleAgent.model.gap")(function* ({
  userId,
  provider,
}: CircleAgentModelGapOptions) {
  const db = yield* PrismaService;

  const credentials = yield* db.thirdPartyModelAuth.findMany({
    where: { userId, provider },
    select: { refreshFailedAt: true },
  });

  const signInLapsed =
    Array.isNonEmptyArray(credentials) &&
    Array.every(credentials, ({ refreshFailedAt }) => refreshFailedAt !== null);

  return (signInLapsed ? "stale" : "none") satisfies CircleAgentModelUnavailableReason;
});

export interface ResolveCircleAgentModelOptions {
  readonly userId: string;
}

export const resolveCircleAgentModel = Effect.fn("circleAgent.model.resolve")(function* ({
  userId,
}: ResolveCircleAgentModelOptions) {
  const { route, fallbackReason } = yield* resolveSubscriptionRoute({
    turnModelId: undefined,
    turnProvider: undefined,
    userId,
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.model.route": route.kind,
    "circle_agent.model.fallback_reason": fallbackReason ?? "none",
  });

  if (route.kind === "subscription") return route;

  const reason = yield* circleAgentModelGap({ userId, provider: undefined });

  return yield* new CircleAgentModelUnavailableError({ reason });
});
