import type { Schema } from "effect";
import type { CardModelResponse } from "#circleChat/cards/model";
import type { StructuringPrompt } from "#circleChat/prompts/cache";
import type { ProviderRoute, RouteCallContext, TaskRoute } from "#circleChat/route/types";
import { Array, Duration, Effect, Option } from "effect";
import { CardTaskModel } from "#circleChat/cards/model";
import { appendToPrompt } from "#circleChat/prompts/cache";
import { cardRepairSuffix } from "#circleChat/prompts/cards";
import { withStructuringTrace } from "#circleChat/route/observability";
import { callWithFallback } from "#circleChat/route/run";

export const MALFORMED_CIRCLE_ANSWER = "The answer didn't match the requested JSON shape";

export interface CircleTaskSpec<A, I extends Record<string, unknown>> {
  readonly schema: Schema.Schema<A, I>;
  readonly prompt: StructuringPrompt;
  readonly promptName: string;
  readonly promptVersion: string;
  readonly problems: (answer: A) => ReadonlyArray<string>;
}

export interface CircleTaskResult<A> {
  readonly route: ProviderRoute;
  readonly first: Option.Option<A>;
  readonly firstProblems: ReadonlyArray<string>;
  readonly answer: Option.Option<A>;
  readonly repaired: boolean;
  readonly problems: ReadonlyArray<string>;
  readonly costUsd: Option.Option<number>;
  readonly latencyMs: number;
  readonly fallbackReason: Option.Option<string>;
}

export interface RunCircleTaskOptions<A, I extends Record<string, unknown>> {
  readonly spec: CircleTaskSpec<A, I>;
  readonly route: TaskRoute;
  readonly context: RouteCallContext;
  readonly requestKey: string;
  readonly privacy: boolean;
}

const problemsOf = <A>(
  problems: (answer: A) => ReadonlyArray<string>,
  response: CardModelResponse<A>,
) => Option.match(response.value, { onNone: () => [MALFORMED_CIRCLE_ANSWER], onSome: problems });

const addCosts = (left: Option.Option<number>, right: Option.Option<number>) =>
  Option.orElse(
    Option.zipWith(left, right, (a, b) => a + b),
    () => Option.orElse(left, () => right),
  );

const attemptRoute = <A, I extends Record<string, unknown>>(
  { spec, context }: RunCircleTaskOptions<A, I>,
  route: ProviderRoute,
) =>
  Effect.gen(function* () {
    const model = yield* CardTaskModel;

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
    const firstProblems = problemsOf(spec.problems, first);

    if (!Array.isNonEmptyReadonlyArray(firstProblems)) {
      return {
        route,
        first: first.value,
        firstProblems,
        answer: first.value,
        repaired: false,
        problems: firstProblems,
        costUsd: first.costUsd,
        latencyMs: Duration.toMillis(elapsed),
        fallbackReason: Option.none(),
      } satisfies CircleTaskResult<A>;
    }

    const [repairElapsed, repaired] = yield* Effect.timed(
      model.generate({
        ...request,
        prompt: appendToPrompt(
          spec.prompt,
          cardRepairSuffix({ previous: Option.getOrNull(first.value), problems: firstProblems }),
        ),
        call: "repair",
      }),
    );

    return {
      route,
      first: first.value,
      firstProblems,
      answer: Option.orElse(repaired.value, () => first.value),
      repaired: true,
      problems: Option.isSome(repaired.value) ? problemsOf(spec.problems, repaired) : firstProblems,
      costUsd: addCosts(first.costUsd, repaired.costUsd),
      latencyMs: Duration.toMillis(Duration.sum(elapsed, repairElapsed)),
      fallbackReason: Option.none(),
    } satisfies CircleTaskResult<A>;
  });

export const runCircleTask = <A, I extends Record<string, unknown>>(
  options: RunCircleTaskOptions<A, I>,
) =>
  callWithFallback({
    route: options.route,
    call: (route) => attemptRoute(options, route),
  }).pipe(
    Effect.map(
      ({ value, unavailable }): CircleTaskResult<A> => ({
        ...value,
        fallbackReason: Option.map(unavailable, ({ provider }) => `${provider}_unavailable`),
      }),
    ),
    withStructuringTrace({
      context: options.context,
      requestKey: options.requestKey,
      privacy: options.privacy,
    }),
  );
