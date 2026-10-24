import type { MemoryEvalHaltReason } from "#evals/memory/runs/halt";
import type { MemoryModelRoute, MemorySubscriptionServices } from "#memory/types";
import { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import { CredentialOwner, UserModelCredentialsProvider } from "@reintersect/effect/services";
import { Array, Effect, Either, Option, Schema } from "effect";
import { REASONING_EFFORTS } from "#ai";

const LOCAL_EVAL_USER_ID = "local-eval";

const CampaignIdSchema = Schema.String.pipe(Schema.pattern(/^[a-z0-9][a-z0-9-]{0,60}$/));

const OpenRouterConfigSchema = Schema.Struct({
  id: CampaignIdSchema,
  route: Schema.Literal("openrouter"),
  model: Schema.String,
  reasoningEffort: Schema.Literal(...REASONING_EFFORTS),
});

const SubscriptionConfigSchema = Schema.Struct({
  id: CampaignIdSchema,
  route: Schema.Literal("subscription"),
  provider: ModelProviderSchema,
  model: Schema.String,
  reasoningEffort: ReasoningEffort,
  catalogId: Schema.optional(Schema.String),
});

export const MemoryCampaignConfigSchema = Schema.Union(
  OpenRouterConfigSchema,
  SubscriptionConfigSchema,
);

export type MemoryCampaignConfig = typeof MemoryCampaignConfigSchema.Type;

class MemoryCampaignModelNotAvailableError extends Schema.TaggedError<MemoryCampaignModelNotAvailableError>()(
  "MemoryCampaignModelNotAvailableError",
  { message: Schema.String },
) {}

class MemoryCampaignReasoningUnsupportedError extends Schema.TaggedError<MemoryCampaignReasoningUnsupportedError>()(
  "MemoryCampaignReasoningUnsupportedError",
  { message: Schema.String },
) {}

const missingCredentialsHalt = (provider: string): MemoryEvalHaltReason => ({
  kind: "stale_credentials",
  provider,
  message: `no local ${provider} credentials: run \`claude\` or \`codex\` once, then rerun the sweep`,
  resetsAt: null,
});

type SubscriptionConfig = Extract<MemoryCampaignConfig, { route: "subscription" }>;

type MemoryCampaignRoute = Either.Either<MemoryModelRoute, MemoryEvalHaltReason>;

const haltedRoute = (reason: MemoryEvalHaltReason): MemoryCampaignRoute => Either.left(reason);

const readyRoute = (route: MemoryModelRoute): MemoryCampaignRoute => Either.right(route);

const subscriptionRoute = Effect.fn("evals.memory.campaign.sweep.subscriptionRoute")(function* (
  config: SubscriptionConfig,
) {
  const umc = yield* UserModelCredentialsProvider;
  const services = yield* Effect.context<MemorySubscriptionServices>();

  const accounts = yield* umc.listAccounts({
    owner: CredentialOwner.User({ userId: LOCAL_EVAL_USER_ID }),
    credentialsType: config.provider,
  });
  const credentials = yield* Option.match(Array.head(accounts), {
    onNone: () => Effect.succeedNone,
    onSome: (account) =>
      umc.getCredentials({
        owner: CredentialOwner.User({ userId: LOCAL_EVAL_USER_ID }),
        credentialsType: config.provider,
        accountId: account.id,
      }),
  });

  if (Option.isNone(credentials)) {
    return haltedRoute(missingCredentialsHalt(config.provider));
  }

  const models = yield* umc.listModels(config.provider, credentials.value);
  const model = Array.findFirst(models, (candidate) => candidate.id === config.model);

  if (Option.isNone(model)) {
    return yield* new MemoryCampaignModelNotAvailableError({
      message: `${config.provider} does not list "${config.model}"; it lists ${Array.join(
        Array.map(models, (candidate) => candidate.id),
        ", ",
      )}`,
    });
  }

  const efforts = model.value.reasoningEfforts ?? [];

  if (!Array.contains(efforts, config.reasoningEffort)) {
    return yield* new MemoryCampaignReasoningUnsupportedError({
      message: `${config.model} does not support reasoning "${config.reasoningEffort}"; it supports ${Array.join(efforts, ", ")}`,
    });
  }

  return readyRoute({
    kind: "subscription",
    model: model.value,
    modelProvider: config.provider,
    reasoningEffort: config.reasoningEffort,
    services,
    userId: LOCAL_EVAL_USER_ID,
  });
});

export const campaignRoute = (config: MemoryCampaignConfig) =>
  config.route === "openrouter"
    ? Effect.succeed(
        readyRoute({
          kind: "openrouter",
          model: config.model,
          reasoningEffort: config.reasoningEffort,
        }),
      )
    : subscriptionRoute(config).pipe(
        Effect.catchTag("LocalModelCredentialsStaleError", (error) =>
          Effect.succeed(
            haltedRoute({
              kind: "stale_credentials",
              provider: error.provider,
              message: error.message,
              resetsAt: null,
            }),
          ),
        ),
      );
