import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { MemorySubscriptionServices } from "#memory/types";
import type { CircleAgentModelRoute, CircleAgentModelUnavailableReason } from "./loopTypes";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { UserModelCredentials } from "@reintersect/effect/services";
import { Array, Effect, Option, pipe } from "effect";
import { FIXTURE_MODEL_FALLBACK, memoryOpenRouterFallback, providerRoute } from "#memory/route";
import {
  MEMORY_SUBSCRIPTION_PROVIDER_ORDER,
  preferredReasoningEffort,
} from "#memory/subscriptionModel";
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

export const routeAcceptsImages = (route: CircleAgentModelRoute) =>
  Array.contains(route.model.inputModalities ?? [], "image");

export type CircleAgentModelSource = "member" | "workspace" | "default";

interface ModelCandidate {
  readonly source: Exclude<CircleAgentModelSource, "default">;
  readonly provider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort: ReasoningEffort | null;
}

interface ResolvedModel {
  readonly route: CircleAgentModelRoute;
  readonly source: CircleAgentModelSource;
}

export interface ResolveCircleAgentModelOptions {
  readonly userId: string;
  readonly memberId: string;
  readonly organizationId: string;
}

const MODEL_SETTING_SELECT = { provider: true, modelId: true, reasoningEffort: true } as const;

const providerOrder = (winning: ModelProvider) =>
  Array.prepend(
    Array.filter(MEMORY_SUBSCRIPTION_PROVIDER_ORDER, (provider) => provider !== winning),
    winning,
  );

interface LoadModelCandidatesOptions {
  readonly memberId: string;
  readonly organizationId: string;
}

const loadModelCandidates = Effect.fn("circleAgent.model.candidates")(function* ({
  memberId,
  organizationId,
}: LoadModelCandidatesOptions) {
  const db = yield* PrismaService;

  const [memberModel, workspaceModels, organization] = yield* Effect.all(
    [
      db.circleAgentMemberModel.findUnique({ where: { memberId }, select: MODEL_SETTING_SELECT }),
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
  const providers = providerOrder(
    organization?.circleAgentProvider ?? ModelProvider.AnthropicClaudeCode,
  );
  const workspaceCandidates = Array.filterMap(providers, (provider) =>
    Array.findFirst(workspaceModels, (row) => row.provider === provider).pipe(
      Option.map((row): ModelCandidate => ({ source: "workspace", ...row })),
    ),
  );
  const memberCandidate = Option.map(
    Option.fromNullable(memberModel),
    (row): ModelCandidate => ({ source: "member", ...row }),
  );

  return { providers, candidates: [...Option.toArray(memberCandidate), ...workspaceCandidates] };
});

const effortFor = (model: ModelDetails, stored: ReasoningEffort | null) =>
  pipe(
    Option.fromNullable(stored),
    Option.filter((effort) => Array.contains(model.reasoningEfforts ?? [], effort)),
    Option.getOrElse(() => preferredReasoningEffort(model)),
  );

interface CandidateRouteOptions {
  readonly candidate: ModelCandidate;
  readonly userId: string;
}

const candidateRoute = Effect.fn("circleAgent.model.candidate")(function* ({
  candidate,
  userId,
}: CandidateRouteOptions) {
  const services = yield* Effect.context<MemorySubscriptionServices>();

  const models = yield* Effect.if(UserModelCredentials.isFixtureModelId(candidate.modelId), {
    onTrue: () =>
      Effect.map(UserModelCredentials.agentFixtureModelsEnabled, (enabled) =>
        Array.filter(
          UserModelCredentials.FIXTURE_MODEL_DETAILS,
          (model) => enabled && model.provider === candidate.provider,
        ),
      ),
    onFalse: () =>
      UserModelCredentials.listUserModels({
        provider: candidate.provider,
        userId,
      }).pipe(
        Effect.map(({ models: listed }) => listed),
        Effect.catchTags({
          ModelCredentialsMissingError: () => Effect.succeed(Array.empty<ModelDetails>()),
          GenericError: () => Effect.succeed(Array.empty<ModelDetails>()),
        }),
      ),
  });

  return Option.map(
    Array.findFirst(models, (model) => model.id === candidate.modelId),
    (model): ResolvedModel => ({
      route: {
        kind: "subscription",
        model,
        modelProvider: candidate.provider,
        reasoningEffort: effortFor(model, candidate.reasoningEffort),
        services,
        userId,
      },
      source: candidate.source,
    }),
  );
});

interface DefaultRouteOptions {
  readonly providers: ReadonlyArray<ModelProvider>;
  readonly userId: string;
}

const defaultRoute = Effect.fn("circleAgent.model.default")(function* ({
  providers,
  userId,
}: DefaultRouteOptions) {
  const resolution = yield* Effect.reduce(
    providers,
    memoryOpenRouterFallback("credentials_missing"),
    (current, provider) =>
      current.route.kind === "subscription" || current.fallbackReason === FIXTURE_MODEL_FALLBACK
        ? Effect.succeed(current)
        : providerRoute({ provider, turnModelId: undefined, userId }),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.model.route": resolution.route.kind,
    "circle_agent.model.fallback_reason": resolution.fallbackReason ?? "none",
  });

  return resolution.route.kind === "subscription"
    ? Option.some<ResolvedModel>({ route: resolution.route, source: "default" })
    : Option.none<ResolvedModel>();
});

export const resolveCircleAgentModel = Effect.fn("circleAgent.model.resolve")(function* ({
  userId,
  memberId,
  organizationId,
}: ResolveCircleAgentModelOptions) {
  const { providers, candidates } = yield* loadModelCandidates({ memberId, organizationId });

  const configured = yield* Effect.reduce(
    candidates,
    Option.none<ResolvedModel>(),
    (found, candidate) =>
      Option.isSome(found) ? Effect.succeed(found) : candidateRoute({ candidate, userId }),
  );
  const resolved = yield* Option.match(configured, {
    onSome: (found) => Effect.succeed(Option.some(found)),
    onNone: () => defaultRoute({ providers, userId }),
  });

  return yield* Option.match(resolved, {
    onSome: ({ route, source }) =>
      Effect.annotateCurrentSpan({
        "circle_agent.model.source": source,
        "circle_agent.model.provider": route.modelProvider,
        "circle_agent.model.id": route.model.id,
      }).pipe(Effect.as(route)),
    onNone: () =>
      circleAgentModelGap({ userId, provider: undefined }).pipe(
        Effect.flatMap((reason) => Effect.fail(new CircleAgentModelUnavailableError({ reason }))),
      ),
  });
});
