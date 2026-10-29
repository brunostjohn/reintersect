import type { ModelProvider } from "@reintersect/database";
import type { AiGenerationError } from "@reintersect/effect/errors";
import type { MemorySubscriptionServices } from "#memory/types";
import { type AiObservability, CredentialOwner } from "@reintersect/effect/services";
import { Array, Console, Duration, Effect, HashMap, Layer, Option } from "effect";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import { subscriptionAdapter } from "#ai/subscription/adapter";
import { generateSubscriptionObject } from "#ai/subscription/generateObject";
import { catalogPrices, loadOpenRouterCatalog } from "#evals/documents/catalog";
import {
  listedLogins,
  listStoryLogins,
  NO_LOGIN_MESSAGE,
  roleModel,
  STORY_EVAL_USER_ID,
  storyReasoningEffort,
} from "#evals/stories/routes/logins";
import { HOME_BRIEF_TASK, HomeBriefModel, HomeBriefModelError } from "#home/briefModel";
import {
  HOME_BRIEF_MODEL,
  HOME_BRIEF_PROMPT_NAME,
  HOME_BRIEF_PROMPT_VERSION,
  HomeBriefModelOutputSchema,
  homeBriefPrompt,
} from "#home/briefPrompt";
import { HomeBriefEvalError } from "./errors";

const HOME_BRIEF_REASONING = "low";

const HOME_BRIEF_OUTPUT_TOKENS = 900;

const withBriefRetry = withModelRetry(
  makeModelRetrySchedule({
    base: Duration.seconds(1),
    delayCap: Duration.seconds(4),
    totalBudget: Duration.seconds(20),
  }),
);

const pickBriefModel = Effect.fn("evals.homeBrief.pickModel")(function* (
  provider: Option.Option<ModelProvider>,
) {
  const logins = yield* listStoryLogins;

  const listed = listedLogins(logins);
  const login = Option.match(provider, {
    onNone: () => Array.head(listed),
    onSome: (wanted) => Array.findFirst(listed, (candidate) => candidate.provider === wanted),
  });
  const missingLogin = Option.match(provider, {
    onNone: () => NO_LOGIN_MESSAGE,
    onSome: (wanted) => `${wanted}: ${NO_LOGIN_MESSAGE}`,
  });

  return yield* Option.match(login, {
    onNone: () => Effect.fail(new HomeBriefEvalError({ message: missingLogin })),
    onSome: (found) =>
      Option.match(roleModel(found, "light"), {
        onNone: () =>
          Effect.fail(
            new HomeBriefEvalError({
              message: `${found.provider} lists no light model; \`pnpm evals stories models\` lists what it offers`,
            }),
          ),
        onSome: (model) => Effect.succeed({ provider: found.provider, model }),
      }),
  });
});

const isGenerationError = (error: { readonly _tag: string }): error is AiGenerationError =>
  error._tag === "AiGenerationError";

export const homeBriefSubscriptionModel = (provider: Option.Option<ModelProvider>) =>
  Layer.effect(
    HomeBriefModel,
    Effect.gen(function* () {
      const services = yield* Effect.context<MemorySubscriptionServices | AiObservability>();

      const picked = yield* pickBriefModel(provider);
      const reasoningEffort = storyReasoningEffort(picked.model, HOME_BRIEF_REASONING);

      yield* subscriptionAdapter({
        instructions: undefined,
        model: picked.model,
        modelProvider: picked.provider,
        reasoningEffort,
        owner: CredentialOwner.User({ userId: STORY_EVAL_USER_ID }),
        accountId: Option.none(),
      }).pipe(
        Effect.mapError(
          (error) =>
            new HomeBriefEvalError({
              message: `home-brief: the ${picked.provider} subscription adapter couldn't start (${error._tag}), so nothing ran. Run \`claude\` or \`codex\` once on this machine to refresh the login, then rerun`,
            }),
        ),
        Effect.provide(services),
      );
      yield* Console.log(
        `home-brief: ${picked.provider} ${picked.model.id} on the local subscription; model calls cost nothing`,
      );

      return new HomeBriefModel({
        model: `${picked.provider}/${picked.model.id}`,
        write: ({ memberId, events, context }) =>
          generateSubscriptionObject({
            instructions: undefined,
            model: picked.model,
            modelProvider: picked.provider,
            prompt: homeBriefPrompt(events, context),
            promptRef: { name: HOME_BRIEF_PROMPT_NAME, version: HOME_BRIEF_PROMPT_VERSION },
            properties: {
              feature: HOME_BRIEF_TASK,
              task: HOME_BRIEF_TASK,
              event_count: events.length,
            },
            reasoningEffort,
            schema: HomeBriefModelOutputSchema,
            spanName: HOME_BRIEF_TASK,
            userId: STORY_EVAL_USER_ID,
          }).pipe(
            withBriefRetry,
            Effect.map(({ value }) => ({ output: value, costUsd: Option.some(0) })),
            Effect.catchAll((error) =>
              isGenerationError(error)
                ? Console.error(
                    `home-brief: a ${picked.provider} ${picked.model.id} call failed (${error.cause._tag})`,
                  ).pipe(Effect.zipRight(Effect.fail(new HomeBriefModelError({ memberId }))))
                : Effect.die(error),
            ),
            Effect.provide(services),
          ),
      });
    }),
  );

export interface GateHomeBriefOpenRouterOptions {
  readonly capUsd: number;
  readonly allowPaid: boolean;
  readonly calls: number;
  readonly inputTokens: number;
  readonly catalogPath: Option.Option<string>;
}

export const gateHomeBriefOpenRouter = Effect.fn("evals.homeBrief.gateOpenRouter")(function* ({
  capUsd,
  allowPaid,
  calls,
  inputTokens,
  catalogPath,
}: GateHomeBriefOpenRouterOptions) {
  const catalog = yield* loadOpenRouterCatalog(catalogPath);

  const outputTokens = calls * HOME_BRIEF_OUTPUT_TOKENS;
  const usd = Option.map(
    HashMap.get(catalogPrices(catalog), HOME_BRIEF_MODEL),
    (price) => inputTokens * price.prompt + outputTokens * price.completion,
  );

  yield* Console.log(
    `home-brief estimate: ${calls} calls to ${HOME_BRIEF_MODEL} (${HOME_BRIEF_REASONING}) on OpenRouter, about ${inputTokens} input and ${outputTokens} output tokens, ${Option.match(usd, { onNone: () => "price unknown", onSome: (value) => `$${value.toFixed(2)}` })}; every paid run needs this estimate and Bruno's go first`,
  );

  if (!allowPaid) {
    return yield* new HomeBriefEvalError({
      message:
        "home-brief run on OpenRouter makes paid model calls. Check OpenRouter /credits, get Bruno's go on the estimate above, then re-run with --allow-paid.",
    });
  }
  if (Option.isNone(usd)) {
    return yield* new HomeBriefEvalError({
      message: `${HOME_BRIEF_MODEL} has no catalogue price, so --cap=${capUsd} can't be checked`,
    });
  }
  if (usd.value > capUsd) {
    return yield* new HomeBriefEvalError({
      message: `the estimate of $${usd.value.toFixed(2)} is above --cap=${capUsd}`,
    });
  }
});
