import type {
  CircleAgentModelRequester,
  CircleAgentModelResolution,
  CircleAgentModelRoute,
  CircleAgentModelSettings,
  CircleAgentModelUnavailableReason,
  CircleAgentPoolGapReason,
} from "./loopTypes";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { CredentialOwner, credentialOwnerWhere } from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option } from "effect";
import { MEMORY_SUBSCRIPTION_PROVIDER_ORDER } from "#memory/subscriptionModel";
import { CircleAgentModelUnavailableError } from "./loopTypes";
import { memberRoute } from "./memberRoute";
import { firstPoolRoute, poolGap } from "./poolRoute";

export interface CircleAgentModelGapOptions {
  readonly owner: CredentialOwner;
  readonly provider: ModelProvider | undefined;
}

export const circleAgentModelGap = Effect.fn("circleAgent.model.gap")(function* ({
  owner,
  provider,
}: CircleAgentModelGapOptions) {
  const db = yield* PrismaService;

  const credentials = yield* db.thirdPartyModelAuth.findMany({
    where: { ...credentialOwnerWhere(owner), provider },
    select: { refreshFailedAt: true },
  });

  const signInLapsed =
    Array.isNonEmptyArray(credentials) &&
    Array.every(credentials, ({ refreshFailedAt }) => refreshFailedAt !== null);

  return (signInLapsed ? "stale" : "none") satisfies CircleAgentModelUnavailableReason;
});

export const routeAcceptsImages = (route: CircleAgentModelRoute) =>
  Array.contains(route.model.inputModalities ?? [], "image");

const MODEL_SETTING_SELECT = { provider: true, modelId: true, reasoningEffort: true } as const;

const providerOrder = (winning: ModelProvider) =>
  Array.prepend(
    Array.filter(MEMORY_SUBSCRIPTION_PROVIDER_ORDER, (provider) => provider !== winning),
    winning,
  );

interface LoadModelSettingsOptions {
  readonly organizationId: string;
  readonly memberId: Option.Option<string>;
}

const loadModelSettings = Effect.fn("circleAgent.model.settings")(function* ({
  organizationId,
  memberId,
}: LoadModelSettingsOptions) {
  const db = yield* PrismaService;

  const memberModel = Effect.transposeMapOption(memberId, (id) =>
    db.circleAgentMemberModel.findUnique({ where: { memberId: id }, select: MODEL_SETTING_SELECT }),
  );
  const [member, workspaceModels, organization] = yield* Effect.all(
    [
      memberModel,
      db.circleAgentWorkspaceModel.findMany({
        where: { organizationId },
        select: MODEL_SETTING_SELECT,
      }),
      db.organization.findUnique({
        where: { id: organizationId },
        select: { circleAgentProvider: true },
      }),
    ],
    { concurrency: "unbounded" },
  );

  return {
    providers: providerOrder(
      organization?.circleAgentProvider ?? ModelProvider.AnthropicClaudeCode,
    ),
    memberModel: Option.flatMap(member, Option.fromNullable),
    workspaceModels,
  } satisfies CircleAgentModelSettings;
});

export interface ResolveCircleAgentModelOptions {
  readonly organizationId: string;
  readonly requester: Option.Option<CircleAgentModelRequester>;
  readonly pool: "first" | "skip";
}

const modelUnavailable = Effect.fn("circleAgent.model.unavailable")(function* ({
  requester,
  pool,
}: Pick<ResolveCircleAgentModelOptions, "requester" | "pool">) {
  const memberGap = yield* Option.match(requester, {
    onNone: () => Effect.succeed<CircleAgentModelUnavailableReason>("pool_unavailable"),
    onSome: ({ userId }) =>
      circleAgentModelGap({ owner: CredentialOwner.User({ userId }), provider: undefined }),
  });
  const reason = memberGap === "none" && pool === "first" ? "pool_unavailable" : memberGap;

  yield* Effect.annotateCurrentSpan({
    "circle_agent.model.member_gap": memberGap,
    "circle_agent.model.unavailable_reason": reason,
  });

  return yield* new CircleAgentModelUnavailableError({ reason });
});

export const resolveCircleAgentModel = Effect.fn("circleAgent.model.resolve")(function* ({
  organizationId,
  requester,
  pool,
}: ResolveCircleAgentModelOptions) {
  const settings = yield* loadModelSettings({
    organizationId,
    memberId: Option.map(requester, ({ memberId }) => memberId),
  });

  const pooled = yield* Effect.if(pool === "first", {
    onTrue: () => firstPoolRoute({ organizationId, settings, exclude: HashSet.empty() }),
    onFalse: () => Effect.succeed(Option.none<CircleAgentModelRoute>()),
  });
  const member = yield* Effect.transposeMapOption(requester, ({ userId }) =>
    memberRoute({ userId, settings }),
  ).pipe(Effect.map(Option.flatten));
  const primary = Option.orElse(pooled, () => member);

  if (Option.isNone(primary)) return yield* modelUnavailable({ requester, pool });

  const poolFallbackReason = yield* Effect.if(pool === "first" && Option.isNone(pooled), {
    onTrue: () => Effect.asSome(poolGap(organizationId)),
    onFalse: () => Effect.succeed(Option.none<CircleAgentPoolGapReason>()),
  });
  const fallback = Option.filter(member, () => Option.isSome(pooled));

  yield* Effect.annotateCurrentSpan({
    "circle_agent.model.source": primary.value.source,
    "circle_agent.model.owner": primary.value.modelOwner,
    "circle_agent.model.provider": primary.value.modelProvider,
    "circle_agent.model.id": primary.value.model.id,
    "circle_agent.model.member_fallback": Option.isSome(fallback),
    "circle_agent.model.pool_fallback_reason": Option.getOrElse(poolFallbackReason, () => "none"),
  });

  return {
    primary: primary.value,
    fallback,
    poolFallbackReason,
  } satisfies CircleAgentModelResolution;
});

const keepFallback = (errorTag: string, fallback: Option.Option<CircleAgentModelRoute>) =>
  Effect.logWarning("Couldn't look for another workspace subscription", { errorTag }).pipe(
    Effect.as(fallback),
  );

export interface NextCircleAgentRouteOptions {
  readonly organizationId: string;
  readonly failedAccountId: string;
  readonly fallback: Option.Option<CircleAgentModelRoute>;
}

export const nextCircleAgentRoute = Effect.fn("circleAgent.model.next")(
  function* ({ organizationId, failedAccountId, fallback }: NextCircleAgentRouteOptions) {
    const settings = yield* loadModelSettings({ organizationId, memberId: Option.none() });

    const pooled = yield* firstPoolRoute({
      organizationId,
      settings,
      exclude: HashSet.make(failedAccountId),
    });

    yield* Effect.annotateCurrentSpan({
      "circle_agent.model.retry_pool": Option.isSome(pooled),
      "circle_agent.model.retry_member": Option.isNone(pooled) && Option.isSome(fallback),
    });

    return Option.orElse(pooled, () => fallback);
  },
  (effect, { fallback }) =>
    effect.pipe(
      Effect.catchTags({
        PrismaConnectionError: ({ _tag }) => keepFallback(_tag, fallback),
        UserModelCredentialsProviderError: ({ _tag }) => keepFallback(_tag, fallback),
      }),
    ),
);
