import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { MemorySubscriptionServices } from "#memory/types";
import type {
  CircleAgentModelRoute,
  CircleAgentModelSetting,
  CircleAgentModelSettings,
  CircleAgentModelSource,
} from "./loopTypes";
import { CredentialOwner, UserModelCredentials } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { circleAgentReasoningEffort, pickCircleAgentModel } from "./modelPreference";
import { firstRoute, workspaceSetting } from "./poolRoute";

const listedMemberModels = (userId: string) => (provider: ModelProvider) =>
  UserModelCredentials.listUserModels({
    provider,
    owner: CredentialOwner.User({ userId }),
  }).pipe(
    Effect.map(({ models }) => models),
    Effect.catchTags({
      ModelCredentialsMissingError: () => Effect.succeed(Array.empty<ModelDetails>()),
      GenericError: () => Effect.succeed(Array.empty<ModelDetails>()),
    }),
  );

const fixtureModels = (provider: ModelProvider) =>
  Effect.map(UserModelCredentials.agentFixtureModelsEnabled, (enabled) =>
    Array.filter(
      UserModelCredentials.FIXTURE_MODEL_DETAILS,
      (model) => enabled && model.provider === provider,
    ),
  );

interface ConfiguredCandidate extends CircleAgentModelSetting {
  readonly source: Exclude<CircleAgentModelSource, "default">;
}

const configuredCandidates = (settings: CircleAgentModelSettings) => [
  ...Option.toArray(
    Option.map(settings.memberModel, (row): ConfiguredCandidate => ({ ...row, source: "member" })),
  ),
  ...Array.filterMap(settings.providers, (provider) =>
    Option.map(
      workspaceSetting(settings, provider),
      (row): ConfiguredCandidate => ({ ...row, source: "workspace" }),
    ),
  ),
];

export interface MemberRouteOptions {
  readonly userId: string;
  readonly settings: CircleAgentModelSettings;
}

interface MemberRouteChoice {
  readonly model: ModelDetails;
  readonly provider: ModelProvider;
  readonly source: CircleAgentModelSource;
  readonly stored: ReasoningEffort | null;
}

export const memberRoute = Effect.fn("circleAgent.model.member")(function* ({
  userId,
  settings,
}: MemberRouteOptions) {
  const services = yield* Effect.context<MemorySubscriptionServices>();

  const listed = yield* Effect.cachedFunction(listedMemberModels(userId));
  const route = ({
    model,
    provider,
    source,
    stored,
  }: MemberRouteChoice): CircleAgentModelRoute => ({
    kind: "subscription",
    model,
    modelProvider: provider,
    reasoningEffort: circleAgentReasoningEffort(model, stored),
    services,
    owner: CredentialOwner.User({ userId }),
    accountId: Option.none(),
    modelOwner: "member",
    source,
  });

  const configured = yield* firstRoute(configuredCandidates(settings), (candidate) =>
    Effect.if(UserModelCredentials.isFixtureModelId(candidate.modelId), {
      onTrue: () => fixtureModels(candidate.provider),
      onFalse: () => listed(candidate.provider),
    }).pipe(
      Effect.map((models) =>
        Option.map(
          Array.findFirst(models, (model) => model.id === candidate.modelId),
          (model) =>
            route({
              model,
              provider: candidate.provider,
              source: candidate.source,
              stored: candidate.reasoningEffort,
            }),
        ),
      ),
    ),
  );

  if (Option.isSome(configured)) return configured;

  return yield* firstRoute(settings.providers, (provider) =>
    Effect.map(listed(provider), (models) =>
      Option.map(pickCircleAgentModel({ provider, models, configured: Option.none() }), (model) =>
        route({ model, provider, source: "default", stored: null }),
      ),
    ),
  );
});
