import type { Schema } from "effect";
import type { CardModelResponse } from "#circleChat/cards/model";
import type { CardTaskKind } from "#circleChat/cards/types";
import type { StructuringPrompt } from "#circleChat/prompts/cache";
import type {
  ProviderRoute,
  RouteCallContext,
  RouteRole,
  TaskRoute,
} from "#circleChat/route/types";
import { Array, Cause, Duration, Effect, Option, Order } from "effect";
import { CardTaskModel } from "#circleChat/cards/model";
import { appendToPrompt } from "#circleChat/prompts/cache";
import { cardRepairSuffix } from "#circleChat/prompts/cards";
import { isRouteUnavailable } from "#circleChat/route/errors";
import { callWithFallback } from "#circleChat/route/run";

export const MALFORMED_ANSWER = "The answer didn't match the requested JSON shape";

export interface CardTaskLeniency<A> {
  readonly problems: ReadonlyArray<string>;
  readonly rank: (output: A) => number;
}

export interface CardTaskSpec<A, I extends Record<string, unknown>> {
  readonly task: CardTaskKind;
  readonly schema: Schema.Schema<A, I>;
  readonly prompt: StructuringPrompt;
  readonly promptName: string;
  readonly promptVersion: string;
  readonly validate: (output: A) => ReadonlyArray<string>;
  readonly lenient?: CardTaskLeniency<A>;
}

export interface CardTaskAttempt<A> {
  readonly route: ProviderRoute;
  readonly output: Option.Option<A>;
  readonly first: Option.Option<A>;
  readonly firstProblems: ReadonlyArray<string>;
  readonly last: Option.Option<A>;
  readonly repaired: boolean;
  readonly problems: ReadonlyArray<string>;
  readonly costUsd: Option.Option<number>;
  readonly latencyMs: number;
  readonly fallbackReason: Option.Option<string>;
}

export type CardShadowAttempt<A> =
  | { readonly _tag: "Ran"; readonly attempt: CardTaskAttempt<A> }
  | { readonly _tag: "Unavailable"; readonly route: ProviderRoute }
  | { readonly _tag: "Failed"; readonly route: ProviderRoute };

export interface CardTaskRun<A> {
  readonly primary: Option.Option<CardTaskAttempt<A>>;
  readonly shadow: Option.Option<CardShadowAttempt<A>>;
}

export interface RunCardTaskOptions<A, I extends Record<string, unknown>> {
  readonly spec: CardTaskSpec<A, I>;
  readonly route: TaskRoute;
  readonly context: Omit<RouteCallContext, "role">;
}

const problemsOf = <A>(
  validate: (output: A) => ReadonlyArray<string>,
  response: CardModelResponse<A>,
) =>
  Option.match(response.value, {
    onNone: () => [MALFORMED_ANSWER],
    onSome: validate,
  });

interface AnswerWithProblems<A> {
  readonly value: Option.Option<A>;
  readonly problems: ReadonlyArray<string>;
}

const leastBadAnswer = <A>(
  lenient: CardTaskLeniency<A> | undefined,
  answers: ReadonlyArray<AnswerWithProblems<A>>,
) =>
  Option.flatMap(Option.fromNullable(lenient), ({ problems: tolerated, rank }) =>
    Array.head(
      Array.sort(
        Array.filterMap(answers, ({ value, problems }) =>
          Option.filter(value, () =>
            Array.every(problems, (problem) => Array.contains(tolerated, problem)),
          ),
        ),
        Order.mapInput(Order.number, rank),
      ),
    ),
  );

const addCosts = (left: Option.Option<number>, right: Option.Option<number>) =>
  Option.orElse(
    Option.zipWith(left, right, (a, b) => a + b),
    () => Option.orElse(left, () => right),
  );

interface GenerateValidOptions<A, I extends Record<string, unknown>> {
  readonly options: RunCardTaskOptions<A, I>;
  readonly route: ProviderRoute;
  readonly role: RouteRole;
}

const generateValid = <A, I extends Record<string, unknown>>({
  options: { spec, context },
  route,
  role,
}: GenerateValidOptions<A, I>) =>
  Effect.gen(function* () {
    const model = yield* CardTaskModel;

    const request = {
      route,
      context: { ...context, role },
      schema: spec.schema,
      promptName: spec.promptName,
      promptVersion: spec.promptVersion,
    };
    const [elapsed, first] = yield* Effect.timed(
      model.generate({ ...request, prompt: spec.prompt, call: "initial" }),
    );
    const firstProblems = problemsOf(spec.validate, first);

    if (!Array.isNonEmptyReadonlyArray(firstProblems)) {
      return { first, second: Option.none<CardModelResponse<A>>(), elapsed, firstProblems };
    }

    const [repairElapsed, second] = yield* Effect.timed(
      model.generate({
        ...request,
        prompt: appendToPrompt(
          spec.prompt,
          cardRepairSuffix({ previous: first.value, problems: firstProblems }),
        ),
        call: "repair",
      }),
    );

    return {
      first,
      second: Option.some(second),
      elapsed: Duration.sum(elapsed, repairElapsed),
      firstProblems,
    };
  }).pipe(
    Effect.map(({ first, second, elapsed, firstProblems }): CardTaskAttempt<A> => {
      const final = Option.getOrElse(second, () => first);
      const problems = Option.match(second, {
        onNone: () => firstProblems,
        onSome: (response) => problemsOf(spec.validate, response),
      });

      return {
        route,
        output: Option.orElse(
          Option.filter(final.value, () => problems.length === 0),
          () =>
            leastBadAnswer(spec.lenient, [
              { value: final.value, problems },
              { value: first.value, problems: firstProblems },
            ]),
        ),
        first: first.value,
        firstProblems,
        last: Option.orElse(final.value, () => first.value),
        repaired: Option.isSome(second),
        problems,
        costUsd: addCosts(
          first.costUsd,
          Option.flatMap(second, ({ costUsd }) => costUsd),
        ),
        latencyMs: Duration.toMillis(elapsed),
        fallbackReason: Option.none(),
      };
    }),
  );

export const runCardTask = <A, I extends Record<string, unknown>>(
  options: RunCardTaskOptions<A, I>,
) =>
  Effect.all(
    {
      primary: callWithFallback({
        route: options.route,
        call: (route) => generateValid({ options, route, role: "primary" }),
      }).pipe(
        Effect.map(({ value, unavailable }) =>
          Option.some({
            ...value,
            fallbackReason: Option.map(unavailable, ({ provider }) => `${provider}_unavailable`),
          }),
        ),
        Effect.catchAllCause((cause) =>
          Effect.logWarning("A conversation card task failed", {
            task: options.spec.task,
            teamId: options.context.teamId,
            cause: Cause.pretty(cause),
          }).pipe(Effect.as(Option.none<CardTaskAttempt<A>>())),
        ),
      ),
      shadow: Effect.transposeMapOption(options.route.shadow, (route) =>
        generateValid({ options, route, role: "shadow" }).pipe(
          Effect.map((attempt): CardShadowAttempt<A> => ({ _tag: "Ran", attempt })),
          Effect.catchIf(isRouteUnavailable, () =>
            Effect.succeed<CardShadowAttempt<A>>({ _tag: "Unavailable", route }),
          ),
          Effect.catchAllCause(() =>
            Effect.succeed<CardShadowAttempt<A>>({ _tag: "Failed", route }),
          ),
        ),
      ),
    },
    { concurrency: 2 },
  );
