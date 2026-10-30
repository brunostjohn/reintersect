import type { TokenUsage } from "@reintersect/effect/services";
import type {
  AssignAnswer,
  AssignCall,
  BackfillRoute,
  BackfillRouteLabel,
  CallUsage,
  SubscriptionBackfillRoute,
} from "#evals/structuring/backfill/types";
import { CredentialOwner, UserModelCredentials } from "@reintersect/effect/services";
import { Array, Effect, Either, Option, Predicate, Schema } from "effect";
import { generateObject } from "#ai";
import { subscriptionAdapter } from "#ai/subscription/adapter";
import { generateSubscriptionObject } from "#ai/subscription/generateObject";
import {
  AssignPlacementOutputSchema,
  assignPromptVersion,
  STRUCTURING_ASSIGN_PROMPT_NAME,
} from "#circleChat/prompts/assign";
import { generationPrompt, promptText } from "#circleChat/prompts/cache";
import { assignRecheckReasoning } from "#circleChat/route/config";
import { withStructuringModelRetry } from "#circleChat/route/retry";
import { findListedModel, NO_LOGIN_MESSAGE } from "#evals/stories/routes/logins";
import { EMPTY_OUTPUT, NO_USAGE } from "#evals/structuring/backfill/call";
import {
  BackfillCallError,
  BackfillRouteError,
  SubscriptionEffortSchema,
} from "#evals/structuring/backfill/types";
import { loadEvalTaskRoute } from "#evals/structuring/routes";

export const BACKFILL_EVAL_USER_ID = "local-eval";

const MALFORMED_CAUSES: ReadonlyArray<string> = [
  "AINoObjectGeneratedErrorCause",
  "AITypeValidationErrorCause",
  "AIJSONParseErrorCause",
];

export const backfillRouteLabel = Effect.fn("evals.structuring.backfill.routeLabel")(function* (
  route: BackfillRoute,
) {
  const recheck = yield* assignRecheckReasoning;

  if (route._tag === "Subscription") {
    return {
      kind: "subscription",
      provider: route.provider,
      model: route.model,
      reasoning: { place: route.reasoning, recheck },
    } satisfies BackfillRouteLabel;
  }

  const { primary } = yield* loadEvalTaskRoute("assign");

  return {
    kind: "openrouter",
    provider: primary.provider,
    model: primary.model,
    reasoning: { place: primary.reasoning, recheck },
  } satisfies BackfillRouteLabel;
});

const MALFORMED: AssignAnswer = {
  outcome: "malformed",
  value: EMPTY_OUTPUT,
  usage: NO_USAGE,
  costUsd: Option.none(),
};

const errorTag = (error: unknown) =>
  Predicate.hasProperty(error, "_tag") ? String(error._tag) : "UnknownError";

const PROMPT_REF = {
  name: STRUCTURING_ASSIGN_PROMPT_NAME,
  version: assignPromptVersion(false),
};

export const openRouterAssignModel = Effect.gen(function* () {
  const label = yield* backfillRouteLabel({ _tag: "OpenRouter" });

  if (label.provider !== "openrouter") {
    return yield* new BackfillRouteError({
      message: `the assign route is ${label.provider}, so there is no OpenRouter model to run; unset AI_STRUCTURING_ASSIGN_PROVIDER`,
    });
  }

  return {
    ...label,
    generate: ({ prompt, pass }: AssignCall) =>
      generateObject({
        model: label.model,
        prompt: generationPrompt(prompt),
        schema: AssignPlacementOutputSchema,
        reasoningEffort: label.reasoning[pass],
        observability: { spanName: STRUCTURING_ASSIGN_PROMPT_NAME, prompt: PROMPT_REF },
      }).pipe(
        withStructuringModelRetry,
        Effect.map(
          ({ value, usage, costUsd }): AssignAnswer => ({
            outcome: "answered",
            value,
            usage: {
              inputTokens: Option.fromNullable(usage.inputTokens),
              cachedInputTokens: Option.fromNullable(usage.cachedInputTokens),
              outputTokens: Option.fromNullable(usage.outputTokens),
              reasoningTokens: Option.fromNullable(usage.reasoningTokens),
            },
            costUsd: Option.fromNullable(costUsd),
          }),
        ),
        Effect.catchTag("MalformedOutput", () => Effect.succeed(MALFORMED)),
        Effect.mapError((error) => new BackfillCallError({ reason: errorTag(error) })),
      ),
  };
});

const subscriptionUsage = (usage: TokenUsage): CallUsage => {
  const cached = (usage.cacheReadInputTokens ?? 0) + (usage.cacheCreationInputTokens ?? 0);

  return {
    inputTokens: Option.map(Option.fromNullable(usage.inputTokens), (input) =>
      usage.cacheReportingExclusive === true ? input + cached : input,
    ),
    cachedInputTokens: Option.fromNullable(usage.cacheReadInputTokens),
    outputTokens: Option.fromNullable(usage.outputTokens),
    reasoningTokens: Option.fromNullable(usage.reasoningTokens),
  };
};

const isMalformed = (error: unknown) =>
  Predicate.hasProperty(error, "cause") &&
  Predicate.hasProperty(error.cause, "_tag") &&
  Array.contains(MALFORMED_CAUSES, String(error.cause._tag));

const failureReason = (error: unknown) =>
  Predicate.hasProperty(error, "cause") && Predicate.hasProperty(error.cause, "_tag")
    ? `${errorTag(error)}:${String(error.cause._tag)}`
    : errorTag(error);

export const subscriptionAssignModel = Effect.fn("evals.structuring.backfill.subscriptionModel")(
  function* (route: SubscriptionBackfillRoute) {
    const owner = CredentialOwner.User({ userId: BACKFILL_EVAL_USER_ID });

    const label = yield* backfillRouteLabel(route);
    const { models } = yield* UserModelCredentials.listUserModels({
      provider: route.provider,
      owner,
    }).pipe(
      Effect.catchTags({
        ModelCredentialsMissingError: () =>
          new BackfillRouteError({ message: `${route.provider}: ${NO_LOGIN_MESSAGE}` }),
        GenericError: ({ message }) =>
          new BackfillRouteError({
            message: `${route.provider} models could not be listed: ${message}`,
          }),
      }),
    );
    const model = yield* Option.match(findListedModel(models, route.model), {
      onNone: () =>
        Effect.fail(
          new BackfillRouteError({
            message: `${route.provider} doesn't list ${route.model}; it lists ${Array.join(
              Array.map(models, ({ id }) => id),
              ", ",
            )}`,
          }),
        ),
      onSome: Effect.succeed,
    });
    const recheck = yield* Either.match(
      Schema.decodeUnknownEither(SubscriptionEffortSchema)(label.reasoning.recheck),
      {
        onLeft: () =>
          Effect.fail(
            new BackfillRouteError({
              message: `the recheck reasoning ${label.reasoning.recheck} (AI_STRUCTURING_ASSIGN_RECHECK_REASONING) has no subscription equivalent`,
            }),
          ),
        onRight: Effect.succeed,
      },
    );
    const efforts = { place: route.reasoning, recheck };
    const unsupported = Array.filter(
      Array.dedupe([efforts.place, efforts.recheck]),
      (effort) => !Array.contains(model.reasoningEfforts ?? [], effort),
    );

    if (Array.isNonEmptyReadonlyArray(unsupported)) {
      return yield* new BackfillRouteError({
        message: `${route.provider} ${model.id} doesn't offer reasoning ${Array.join(unsupported, " or ")}; it offers ${Array.join(model.reasoningEfforts ?? [], ", ")}`,
      });
    }

    yield* subscriptionAdapter({
      instructions: undefined,
      model,
      modelProvider: route.provider,
      reasoningEffort: efforts.place,
      owner,
      accountId: Option.none(),
    }).pipe(
      Effect.mapError(
        (error) =>
          new BackfillRouteError({
            message: `the ${route.provider} subscription adapter couldn't start (${errorTag(error)}), so nothing ran. Run \`claude\` or \`codex\` once on this machine to refresh the login, then rerun`,
          }),
      ),
    );

    return {
      ...label,
      model: model.id,
      generate: ({ prompt, pass }: AssignCall) =>
        generateSubscriptionObject({
          instructions: undefined,
          model,
          modelProvider: route.provider,
          prompt: promptText(prompt),
          promptRef: PROMPT_REF,
          properties: { feature: "structuring_eval", task: "assign", pass },
          reasoningEffort: efforts[pass],
          schema: AssignPlacementOutputSchema,
          spanName: STRUCTURING_ASSIGN_PROMPT_NAME,
          userId: BACKFILL_EVAL_USER_ID,
        }).pipe(
          withStructuringModelRetry,
          Effect.map(
            ({ value, usage }): AssignAnswer => ({
              outcome: "answered",
              value,
              usage: subscriptionUsage(usage),
              costUsd: Option.some(0),
            }),
          ),
          Effect.catchAll((error) =>
            isMalformed(error)
              ? Effect.succeed(MALFORMED)
              : Effect.fail(new BackfillCallError({ reason: failureReason(error) })),
          ),
        ),
    };
  },
);
