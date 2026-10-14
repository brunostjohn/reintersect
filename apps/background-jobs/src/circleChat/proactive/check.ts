import type { Schema } from "effect";
import type { CircleTaskResult } from "#circleChat/circleTask";
import type { PromptParts } from "#circleChat/prompts/cache";
import type {
  ProactiveCall,
  ProactiveCheck,
  ProactiveCheckFailure,
  ProactiveContext,
  ProactiveSilentReason,
  ProactiveSpeech,
  ProactiveVerdict,
} from "./types.ts";
import { Cause, Effect, Option } from "effect";
import { runCircleTask } from "#circleChat/circleTask";
import { structuringCacheKey } from "#circleChat/prompts/cache";
import { loadTaskRoute } from "#circleChat/route/config";
import { isRouteUnavailable } from "#circleChat/route/errors";
import { STUCK_RULE_VERSION } from "./config.ts";

export const silent = (reason: ProactiveSilentReason): ProactiveVerdict => ({
  _tag: "Silent",
  reason,
});

export const speak = (speech: ProactiveSpeech): ProactiveVerdict => ({ _tag: "Speak", speech });

const RULES_CALL: ProactiveCall = {
  provider: "rules",
  pipeline: "rules",
  model: Option.none(),
  promptVersion: STUCK_RULE_VERSION,
  costUsd: Option.none(),
  latencyMs: Option.none(),
  fallbackReason: Option.none(),
};

export const ruleCheck = (input: unknown, verdict: ProactiveVerdict): ProactiveCheck => ({
  input,
  answer: Option.none(),
  call: RULES_CALL,
  failure: Option.none(),
  verdict,
});

export type ProactiveModelTask = "reopens" | "same_topic" | "answerable";

export interface ModelCheckOptions<A, I extends Record<string, unknown>> {
  readonly context: ProactiveContext;
  readonly task: ProactiveModelTask;
  readonly input: unknown;
  readonly schema: Schema.Schema<A, I>;
  readonly prompt: PromptParts;
  readonly promptVersion: string;
  readonly privacy: boolean;
  readonly problems: (answer: A) => ReadonlyArray<string>;
  readonly verdict: (answer: A) => ProactiveVerdict;
}

const failedCheck = <A, I extends Record<string, unknown>>(
  options: ModelCheckOptions<A, I>,
  failure: ProactiveCheckFailure,
): ProactiveCheck => ({
  input: options.input,
  answer: Option.none(),
  call: {
    ...RULES_CALL,
    provider: "none",
    pipeline: "frontier",
    promptVersion: options.promptVersion,
  },
  failure: Option.some(failure),
  verdict: silent("check_failed"),
});

const ranCheck = <A, I extends Record<string, unknown>>(
  options: ModelCheckOptions<A, I>,
  result: CircleTaskResult<A>,
): ProactiveCheck => {
  const valid = Option.filter(result.answer, () => result.problems.length === 0);

  return {
    input: options.input,
    answer: result.answer,
    call: {
      provider: result.route.provider,
      pipeline: "frontier",
      model: Option.some(result.route.model),
      promptVersion: options.promptVersion,
      costUsd: result.costUsd,
      latencyMs: Option.some(result.latencyMs),
      fallbackReason: result.fallbackReason,
    },
    failure: Option.isNone(valid) ? Option.some<ProactiveCheckFailure>("failed") : Option.none(),
    verdict: Option.match(valid, {
      onNone: () => silent("check_failed"),
      onSome: options.verdict,
    }),
  };
};

export const runModelCheck = <A, I extends Record<string, unknown>>(
  options: ModelCheckOptions<A, I>,
) =>
  Effect.gen(function* () {
    const route = yield* loadTaskRoute(options.task);

    return yield* runCircleTask({
      spec: {
        schema: options.schema,
        prompt: {
          ...options.prompt,
          cacheKey: structuringCacheKey({
            task: options.task,
            scopeId: options.context.circle.teamId,
          }),
        },
        promptName: `circle_chat_${options.task}`,
        promptVersion: options.promptVersion,
        problems: options.problems,
      },
      route,
      context: {
        organizationId: options.context.circle.organizationId,
        teamId: options.context.circle.teamId,
        task: options.task,
        role: "primary",
        pass: "proactive",
      },
      requestKey: options.context.requestKey,
      privacy: options.context.privacy || options.privacy,
    }).pipe(
      Effect.map((result) => ranCheck(options, result)),
      Effect.catchIf(isRouteUnavailable, () => Effect.succeed(failedCheck(options, "unavailable"))),
      Effect.catchAll((error) =>
        Effect.logWarning("A proactive check failed; Reintersect stays quiet", {
          task: options.task,
          teamId: options.context.circle.teamId,
          error: Cause.pretty(Cause.fail(error)),
        }).pipe(Effect.as(failedCheck(options, "failed"))),
      ),
    );
  });
