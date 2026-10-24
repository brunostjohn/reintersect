import type { ModelProvider } from "@reintersect/database";
import type { CircleAgentModelRoute } from "#circleAgent/loopTypes";
import type { MemorySubscriptionServices } from "#memory/types";
import { CredentialOwner, UserModelCredentials } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { circleAgentReasoningEffort, pickCircleAgentModel } from "#circleAgent/modelPreference";
import { firstRoute } from "#circleAgent/poolRoute";
import { CircleAgentEvalError } from "#evals/circleAgent/types";
import { MEMORY_SUBSCRIPTION_PROVIDER_ORDER } from "#memory/subscriptionModel";

export const CIRCLE_AGENT_EVAL_USER_ID = "local-eval";

const NO_LOGIN_MESSAGE =
  "no local claude or codex login answered with a usable model: run `claude` or `codex` once on this machine, then rerun";

const providerRoute = Effect.fn("evals.circleAgent.route.provider")(function* (
  provider: ModelProvider,
) {
  const services = yield* Effect.context<MemorySubscriptionServices>();

  const { models } = yield* UserModelCredentials.listUserModels({
    provider,
    owner: CredentialOwner.User({ userId: CIRCLE_AGENT_EVAL_USER_ID }),
  }).pipe(
    Effect.catchTags({
      ModelCredentialsMissingError: () =>
        new CircleAgentEvalError({ message: `${provider}: ${NO_LOGIN_MESSAGE}` }),
      GenericError: ({ message }) =>
        new CircleAgentEvalError({ message: `${provider} models could not be listed: ${message}` }),
    }),
  );

  return Option.map(
    pickCircleAgentModel({ provider, models, configured: Option.none() }),
    (model): CircleAgentModelRoute => ({
      kind: "subscription",
      model,
      modelProvider: provider,
      reasoningEffort: circleAgentReasoningEffort(model, null),
      services,
      owner: CredentialOwner.User({ userId: CIRCLE_AGENT_EVAL_USER_ID }),
      accountId: Option.none(),
      modelOwner: "member",
      source: "default",
    }),
  );
});

const productionRoute = firstRoute(MEMORY_SUBSCRIPTION_PROVIDER_ORDER, (provider) =>
  providerRoute(provider).pipe(
    Effect.catchTag("CircleAgentEvalError", () => Effect.succeed(Option.none())),
  ),
);

export const circleAgentEvalRoute = Effect.fn("evals.circleAgent.route")(function* (
  provider: Option.Option<ModelProvider>,
) {
  const route = yield* Option.match(provider, {
    onNone: () => productionRoute,
    onSome: providerRoute,
  });

  return yield* Option.match(route, {
    onNone: () => Effect.fail(new CircleAgentEvalError({ message: NO_LOGIN_MESSAGE })),
    onSome: Effect.succeed,
  });
});
