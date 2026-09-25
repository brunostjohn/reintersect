import { FetchHttpClient } from "@effect/platform";
import { AgentMemory } from "@reintersect/agent-memory";
import {
  resolveSubscriptionRoute,
  subscriptionRoutingEnabled,
} from "@reintersect/background-jobs/memory";
import { PrismaService } from "@reintersect/database";
import {
  AiObservabilityFromConfig,
  LivePrismaLayer,
  MeilisearchService,
  PosthogService,
  RedisClientService,
  RedisKeyValueStoreLayer,
  UserModelCredentials,
} from "@reintersect/effect/services";
import { Effect, Layer, Logger, LogLevel, Option } from "effect";
import { memoryExtrasEnabled } from "#memoryExtrasFlag";
import { searchAnswerText } from "#searchAnswer/generation";
import { searchAnswerRetrieval } from "#searchAnswer/retrieval";

const DEFAULT_EMAIL = "bruno@reintersect.com";

const DEFAULT_QUERIES = [
  "who works on notifications",
  "who is working on decisions",
  "who owns billing",
  "did we decide to remove WaitCommand",
  "why did we defer the codex prompt cache",
  "what is the plan for pricing",
  "what did we decide about the agent memory backfill",
  "is decision processing enabled in playwright",
] as const;

const ANSWER_PREVIEW_LENGTH = 120;

const memberFor = Effect.fn("searchAnswerReplay.member")(function* (email: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirst({
    where: { user: { email } },
    select: { id: true, organizationId: true, user: { select: { id: true, email: true } } },
  });

  return yield* Option.fromNullable(member);
});

const oneLine = (text: string) =>
  text.replaceAll(/\s+/g, " ").trim().slice(0, ANSWER_PREVIEW_LENGTH);

const replay = Effect.gen(function* () {
  const [, , emailArgument, ...queryArguments] = process.argv;
  const email = emailArgument ?? DEFAULT_EMAIL;
  const queries = queryArguments.length === 0 ? [...DEFAULT_QUERIES] : queryArguments;

  const { id: memberId, organizationId, user } = yield* memberFor(email);
  const extrasEnabled = yield* memoryExtrasEnabled({ org: { id: organizationId }, user });
  const routingEnabled = yield* subscriptionRoutingEnabled;
  const { fallbackReason, route } = yield* resolveSubscriptionRoute({
    turnModelId: undefined,
    turnProvider: undefined,
    userId: user.id,
  });

  yield* Effect.logInfo("The search answer gates resolved", {
    email,
    extrasEnabled,
    routingEnabled,
    routeKind: route.kind,
    fallbackReason: fallbackReason ?? "none",
    model: route.kind === "subscription" ? route.model.id : "none",
  });

  if (route.kind !== "subscription") return;

  yield* Effect.forEach(queries, (query) =>
    Effect.gen(function* () {
      const sources = yield* searchAnswerRetrieval({
        memberId,
        orgId: organizationId,
        query,
        userId: user.id,
      });
      const answer = yield* searchAnswerText({
        orgId: organizationId,
        query,
        route,
        sources,
      });
      const summary = Option.match(answer, {
        onNone: () => ({ latencyMs: 0, citations: 0, answer: "none" }),
        onSome: ({ answer: text, citations, latencyMs }) => ({
          latencyMs: Math.round(latencyMs),
          citations: citations.length,
          answer: oneLine(text),
        }),
      });

      yield* Effect.logInfo("The search answer replayed", {
        query,
        routeKind: route.kind,
        facts: sources.facts.length,
        passages: sources.passages.length,
        people: sources.people.length,
        answered: Option.isSome(answer),
        ...summary,
      });
    }),
  );
});

const PrismaLayer = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));
const RedisLayer = RedisClientService.Default;

const ReplayLayer = Layer.mergeAll(
  PrismaLayer,
  MeilisearchService.Default,
  PosthogService.Default,
  RedisLayer,
  RedisKeyValueStoreLayer.pipe(Layer.provide(RedisLayer)),
  FetchHttpClient.layer,
  AiObservabilityFromConfig,
  AgentMemory.DefaultWithoutDependencies.pipe(
    Layer.provide(Layer.mergeAll(PrismaLayer, MeilisearchService.Default)),
  ),
  UserModelCredentials.Live.pipe(
    Layer.provide(Layer.mergeAll(RedisLayer, PrismaLayer, FetchHttpClient.layer)),
  ),
);

await replay.pipe(
  Effect.provide(ReplayLayer),
  Logger.withMinimumLogLevel(LogLevel.Info),
  Effect.scoped,
  Effect.runPromise,
);
