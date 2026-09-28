import type { ModelProvider } from "@reintersect/database";
import type { CircleAgentModelRoute } from "#circleAgent/loopTypes";
import type { MemorySubscriptionServices } from "#memory/types";
import { UserModelCredentials } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { CircleAgentEvalError } from "#evals/circleAgent/types";
import { resolveSubscriptionRoute } from "#memory/route";
import { resolveMemorySubscriptionModel } from "#memory/subscriptionModel";

export const CIRCLE_AGENT_EVAL_USER_ID = "local-eval";

const NO_LOGIN_MESSAGE =
  "no local claude or codex login answered with a usable model: run `claude` or `codex` once on this machine, then rerun";

const pinnedProviderRoute = Effect.fn("evals.circleAgent.route.pinned")(function* (
  provider: ModelProvider,
) {
  const services = yield* Effect.context<MemorySubscriptionServices>();

  const { models } = yield* UserModelCredentials.listUserModels({
    provider,
    userId: CIRCLE_AGENT_EVAL_USER_ID,
  }).pipe(
    Effect.catchTags({
      ModelCredentialsMissingError: () =>
        new CircleAgentEvalError({ message: `${provider}: ${NO_LOGIN_MESSAGE}` }),
      GenericError: ({ message }) =>
        new CircleAgentEvalError({ message: `${provider} models could not be listed: ${message}` }),
    }),
  );
  const resolved = yield* resolveMemorySubscriptionModel({
    provider,
    models,
    turnModelId: undefined,
  });

  return Option.map(
    resolved,
    ({ model, reasoningEffort }) =>
      ({
        kind: "subscription",
        model,
        modelProvider: provider,
        reasoningEffort,
        services,
        userId: CIRCLE_AGENT_EVAL_USER_ID,
      }) satisfies CircleAgentModelRoute,
  );
});

const productionRoute = resolveSubscriptionRoute({
  turnModelId: undefined,
  turnProvider: undefined,
  userId: CIRCLE_AGENT_EVAL_USER_ID,
}).pipe(
  Effect.map(({ route }) =>
    route.kind === "subscription" ? Option.some(route) : Option.none<CircleAgentModelRoute>(),
  ),
);

export const circleAgentEvalRoute = Effect.fn("evals.circleAgent.route")(function* (
  provider: Option.Option<ModelProvider>,
) {
  const route = yield* Option.match(provider, {
    onNone: () => productionRoute,
    onSome: pinnedProviderRoute,
  });

  return yield* Option.match(route, {
    onNone: () => Effect.fail(new CircleAgentEvalError({ message: NO_LOGIN_MESSAGE })),
    onSome: Effect.succeed,
  });
});
