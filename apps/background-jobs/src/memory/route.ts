import type { ModelProvider, Prisma } from "@reintersect/database";
import type { ModelDetails } from "@reintersect/effect/schema";
import type {
  MemoryConversationEvent,
  MemoryConversationOwner,
  MemoryModelRoute,
  MemorySubscriptionFallbackReason,
  MemorySubscriptionServices,
} from "#memory/types";
import { PrismaService } from "@reintersect/database";
import { UserModelCredentials } from "@reintersect/effect/services";
import { Array, Config, Effect, Option, pipe } from "effect";
import {
  MEMORY_SUBSCRIPTION_PROVIDER_ORDER,
  resolveMemorySubscriptionModel,
} from "#memory/subscriptionModel";

export const OPENROUTER_ROUTE = { kind: "openrouter" } as const satisfies MemoryModelRoute;

export interface MemoryRouteResolution {
  readonly route: MemoryModelRoute;
  readonly fallbackReason: MemorySubscriptionFallbackReason | undefined;
}

export const memoryOpenRouterFallback = (
  fallbackReason: MemorySubscriptionFallbackReason,
): MemoryRouteResolution => ({ route: OPENROUTER_ROUTE, fallbackReason });

export const FIXTURE_MODEL_FALLBACK: MemorySubscriptionFallbackReason = "fixture_model";

export const memoryGenerationRoute = (resolution: MemoryRouteResolution) =>
  resolution.fallbackReason === FIXTURE_MODEL_FALLBACK
    ? Option.none<MemoryRouteResolution>()
    : Option.some(resolution);

export const subscriptionRoutingEnabled = Config.boolean(
  "AI_MEMORY_SUBSCRIPTION_ROUTING_ENABLED",
).pipe(Config.withDefault(true), Effect.orDie);

const TRIGGER_MEMBER_SELECT = {
  deactivated: true,
  organizationId: true,
  userId: true,
} satisfies Prisma.MemberSelect;

type TriggerMember = Prisma.MemberGetPayload<{ select: typeof TRIGGER_MEMBER_SELECT }>;

export interface MemoryRouteConversation {
  readonly id: string;
  readonly member: { readonly deactivated: boolean; readonly userId: string };
  readonly memberId: string;
  readonly modelId: string | null;
  readonly modelProvider: ModelProvider | null;
  readonly organizationId: string;
}

interface SubscriptionRouteOptions {
  readonly models: ReadonlyArray<ModelDetails>;
  readonly modelProvider: ModelProvider;
  readonly turnModelId: string | undefined;
  readonly userId: string;
}

const subscriptionRoute = Effect.fn("memory.route.subscriptionModel")(function* ({
  models,
  modelProvider,
  turnModelId,
  userId,
}: SubscriptionRouteOptions) {
  const services = yield* Effect.context<MemorySubscriptionServices>();

  const resolved = yield* resolveMemorySubscriptionModel({
    provider: modelProvider,
    models,
    turnModelId,
  });

  if (Option.isNone(resolved)) return memoryOpenRouterFallback("model_unavailable");

  const fixtureModels = yield* UserModelCredentials.agentFixtureModelsEnabled;

  if (
    fixtureModels &&
    UserModelCredentials.isFixtureModelId(turnModelId ?? resolved.value.model.id)
  )
    return memoryOpenRouterFallback(FIXTURE_MODEL_FALLBACK);

  return {
    route: {
      kind: "subscription",
      model: resolved.value.model,
      modelProvider,
      reasoningEffort: resolved.value.reasoningEffort,
      services,
      userId,
    },
    fallbackReason: undefined,
  } satisfies MemoryRouteResolution;
});

const routeSettled = ({ fallbackReason, route }: MemoryRouteResolution) =>
  route.kind === "subscription" || fallbackReason === FIXTURE_MODEL_FALLBACK;

const providerOutcome = ({ fallbackReason, route }: MemoryRouteResolution) =>
  route.kind === "subscription" ? "selected" : fallbackReason;

export interface ProviderRouteOptions {
  readonly provider: ModelProvider;
  readonly turnModelId: string | undefined;
  readonly userId: string;
}

export const providerRoute = Effect.fn("memory.route.provider")(function* ({
  provider,
  turnModelId,
  userId,
}: ProviderRouteOptions) {
  const resolution = yield* UserModelCredentials.listUserModels({
    provider,
    owner: UserModelCredentials.CredentialOwner.User({ userId }),
  }).pipe(
    Effect.flatMap(({ models }) =>
      subscriptionRoute({ models, modelProvider: provider, turnModelId, userId }),
    ),
    Effect.catchTags({
      ModelCredentialsMissingError: () =>
        Effect.succeed(memoryOpenRouterFallback("credentials_missing")),
      GenericError: () => Effect.succeed(memoryOpenRouterFallback("model_unavailable")),
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "memory.route.provider": provider,
    "memory.route.provider_outcome": providerOutcome(resolution),
  });

  return resolution;
});

export interface ResolveSubscriptionRouteOptions {
  readonly turnModelId: string | undefined;
  readonly turnProvider: ModelProvider | undefined;
  readonly userId: string;
}

export const resolveSubscriptionRoute = Effect.fn("memory.route.providerPreference")(function* ({
  turnModelId,
  turnProvider,
  userId,
}: ResolveSubscriptionRouteOptions) {
  return yield* Effect.reduce(
    MEMORY_SUBSCRIPTION_PROVIDER_ORDER,
    memoryOpenRouterFallback("credentials_missing"),
    (resolution, provider) =>
      routeSettled(resolution)
        ? Effect.succeed(resolution)
        : providerRoute({
            provider,
            turnModelId: provider === turnProvider ? turnModelId : undefined,
            userId,
          }),
  );
});

export interface ResolveConversationMemoryRouteOptions {
  readonly conversation: MemoryRouteConversation;
  readonly events: ReadonlyArray<MemoryConversationEvent>;
  readonly owner: MemoryConversationOwner;
}

export const resolveConversationMemoryRoute = Effect.fn("memory.route.conversation")(
  function* ({ conversation, events, owner }: ResolveConversationMemoryRouteOptions) {
    const db = yield* PrismaService;
    const routingEnabled = yield* subscriptionRoutingEnabled;

    if (!routingEnabled) return memoryOpenRouterFallback("routing_disabled");

    const turn = pipe(
      events,
      Array.filterMap(({ assistantMessage }) => Option.fromNullable(assistantMessage)),
      Array.last,
    );
    const modelProvider = pipe(
      turn,
      Option.flatMapNullable(({ modelProvider: turnProvider }) => turnProvider),
      Option.orElse(() => Option.fromNullable(conversation.modelProvider)),
    );

    if (Option.isNone(modelProvider)) return memoryOpenRouterFallback("no_trigger");

    const triggerMemberId = pipe(
      turn,
      Option.flatMapNullable(({ triggeredById }) => triggeredById),
      Option.getOrElse(() => conversation.memberId),
    );
    const trigger = yield* Effect.if(triggerMemberId === owner.memberId, {
      onTrue: () =>
        Effect.succeed(
          Option.some<TriggerMember>({
            deactivated: conversation.member.deactivated,
            organizationId: conversation.organizationId,
            userId: owner.userId,
          }),
        ),
      onFalse: () =>
        db.member
          .findUnique({ where: { id: triggerMemberId }, select: TRIGGER_MEMBER_SELECT })
          .pipe(Effect.map(Option.fromNullable)),
    });

    if (
      Option.isNone(trigger) ||
      trigger.value.deactivated ||
      trigger.value.organizationId !== conversation.organizationId
    )
      return memoryOpenRouterFallback("member_deactivated");

    return yield* resolveSubscriptionRoute({
      turnModelId: conversation.modelId ?? undefined,
      turnProvider: modelProvider.value,
      userId: trigger.value.userId,
    });
  },
  (effect, { conversation }) =>
    effect.pipe(
      Effect.catchTag("PrismaConnectionError", (error) =>
        Effect.logWarning("The memory route could not read the trigger member", {
          conversationId: conversation.id,
          message: error.message,
        }).pipe(Effect.as(memoryOpenRouterFallback("unclassified"))),
      ),
      Effect.map(memoryGenerationRoute),
    ),
);
