import type { Schema } from "effect";
import type { ProviderRoute, TaskRoute } from "#circleChat/route/types";
import type { DmTaskContext } from "./types.ts";
import { withAiTrace } from "@reintersect/effect/services";
import { Array, Duration, Effect, Option } from "effect";
import { withAiPrivacyWhen } from "#ai/discordPrivacy";
import { cardRepairPrompt } from "#circleChat/prompts/cards";
import { loadTaskRoute } from "#circleChat/route/config";
import { callWithFallback } from "#circleChat/route/run";
import { DmTaskModel, dmTaskProperties } from "./model.ts";

export const MALFORMED_DM_ANSWER = "The answer didn't match the requested JSON shape";

export interface DmTaskSpec<A, I extends Record<string, unknown>> {
  readonly schema: Schema.Schema<A, I>;
  readonly prompt: string;
  readonly promptName: string;
  readonly promptVersion: string;
  readonly problems: (answer: A) => ReadonlyArray<string>;
}

export interface DmTaskResult<A> {
  readonly route: ProviderRoute;
  readonly first: Option.Option<A>;
  readonly firstProblems: ReadonlyArray<string>;
  readonly last: Option.Option<A>;
  readonly answer: Option.Option<A>;
  readonly problems: ReadonlyArray<string>;
  readonly repaired: boolean;
  readonly fallbackReason: Option.Option<string>;
  readonly costUsd: Option.Option<number>;
  readonly latencyMs: number;
}

export interface RunDmTaskOptions<A, I extends Record<string, unknown>> {
  readonly spec: DmTaskSpec<A, I>;
  readonly context: DmTaskContext;
  readonly requestKey: string;
  readonly route?: TaskRoute;
}

const problemsOf = <A>(problems: (answer: A) => ReadonlyArray<string>, value: Option.Option<A>) =>
  Option.match(value, { onNone: () => [MALFORMED_DM_ANSWER], onSome: problems });

const addCosts = (left: Option.Option<number>, right: Option.Option<number>) =>
  Option.orElse(
    Option.zipWith(left, right, (a, b) => a + b),
    () => Option.orElse(left, () => right),
  );

const attemptRoute = <A, I extends Record<string, unknown>>(
  { spec, context }: RunDmTaskOptions<A, I>,
  route: ProviderRoute,
) =>
  Effect.gen(function* () {
    const model = yield* DmTaskModel;

    const request = {
      route,
      context,
      schema: spec.schema,
      promptName: spec.promptName,
      promptVersion: spec.promptVersion,
    };
    const [elapsed, first] = yield* Effect.timed(
      model.generate({ ...request, prompt: spec.prompt, call: "initial" }),
    );
    const firstProblems = problemsOf(spec.problems, first.value);

    if (!Array.isNonEmptyReadonlyArray(firstProblems)) {
      return {
        route,
        first: first.value,
        firstProblems,
        last: first.value,
        answer: first.value,
        problems: firstProblems,
        repaired: false,
        fallbackReason: Option.none(),
        costUsd: first.costUsd,
        latencyMs: Duration.toMillis(elapsed),
      } satisfies DmTaskResult<A>;
    }

    const [repairElapsed, repaired] = yield* Effect.timed(
      model.generate({
        ...request,
        prompt: cardRepairPrompt({
          prompt: spec.prompt,
          previous: Option.getOrNull(first.value),
          problems: firstProblems,
        }),
        call: "repair",
      }),
    );
    const problems = Option.isSome(repaired.value)
      ? problemsOf(spec.problems, repaired.value)
      : firstProblems;
    const last = Option.orElse(repaired.value, () => first.value);

    return {
      route,
      first: first.value,
      firstProblems,
      last,
      answer: Option.filter(last, () => problems.length === 0),
      problems,
      repaired: true,
      fallbackReason: Option.none(),
      costUsd: addCosts(first.costUsd, repaired.costUsd),
      latencyMs: Duration.toMillis(Duration.sum(elapsed, repairElapsed)),
    } satisfies DmTaskResult<A>;
  });

export const runDmTask = <A, I extends Record<string, unknown>>(options: RunDmTaskOptions<A, I>) =>
  Effect.gen(function* () {
    const { context } = options;

    const route = yield* Option.match(Option.fromNullable(options.route), {
      onNone: () => loadTaskRoute(context.task),
      onSome: Effect.succeed,
    });
    const { value, unavailable } = yield* callWithFallback({
      route,
      call: (providerRoute) => attemptRoute(options, providerRoute),
    }).pipe(
      withAiTrace({
        name: `dm_${context.task}`,
        sessionId: options.requestKey,
        groups: { organization: context.organizationId },
        properties: dmTaskProperties(context),
      }),
      withAiPrivacyWhen(context.privacy),
    );
    const fallbackReason = Option.map(unavailable, ({ provider }) => `${provider}_unavailable`);

    return { ...value, fallbackReason } satisfies DmTaskResult<A>;
  });
