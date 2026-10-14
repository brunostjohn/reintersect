import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import type { TaskRoute } from "#circleChat/route/types";
import { AiError } from "@effect/ai";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option, Ref, Schema } from "effect";
import { titleProblems } from "#circleChat/cards/gates";
import { CardTaskModel } from "#circleChat/cards/model";
import { MALFORMED_ANSWER, runCardTask } from "#circleChat/cards/task";
import { promptText } from "#circleChat/prompts/cache";
import { TitleAnswerSchema } from "#circleChat/prompts/cards";
import { DEFAULT_TASK_ROUTES } from "#circleChat/route/config";
import { ProviderNotConfiguredError } from "#circleChat/route/errors";

interface Seen {
  readonly model: string;
  readonly call: string;
  readonly prompt: string;
}

const REPAIR_FAILS = "repair-fails";

const stubModel = (answers: ReadonlyArray<unknown>, seen: Ref.Ref<ReadonlyArray<Seen>>) => {
  const queue = [...answers];

  return Layer.succeed(
    CardTaskModel,
    new CardTaskModel({
      generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
        Effect.gen(function* () {
          yield* Ref.update(seen, (calls) => [
            ...calls,
            { model: request.route.model, call: request.call, prompt: promptText(request.prompt) },
          ]);

          if (request.route.provider === "reintersect-ml") {
            return yield* new ProviderNotConfiguredError({
              provider: "reintersect-ml",
              task: request.context.task,
            });
          }

          const answer = queue.shift();

          if (answer === REPAIR_FAILS) {
            return yield* new AiError.UnknownError({
              module: "OpenRouterClient",
              method: "generateObject",
              description: "The repair call failed",
            });
          }
          if (answer === undefined) {
            return {
              value: Option.none<A>(),
              costUsd: Option.none(),
            } satisfies CardModelResponse<A>;
          }

          return {
            value: Schema.decodeUnknownOption(request.schema)(answer),
            costUsd: Option.some(0.001),
          } satisfies CardModelResponse<A>;
        }),
    }),
  );
};

const titleRoute = (overrides: Partial<TaskRoute> = {}): TaskRoute => ({
  task: "title",
  primary: DEFAULT_TASK_ROUTES.title,
  shadow: Option.none(),
  fallback: DEFAULT_TASK_ROUTES.title,
  ...overrides,
});

const run = (route: TaskRoute) =>
  runCardTask({
    spec: {
      task: "title",
      schema: TitleAnswerSchema,
      prompt: "Write a title",
      promptName: "circle_chat_title",
      promptVersion: "test",
      validate: titleProblems,
    },
    route,
    context: { organizationId: "org-1", teamId: "team-1", task: "title", pass: "card" },
  });

describe("runCardTask", () => {
  it.effect("retries once with the problems and keeps a valid repair", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const result = yield* run(titleRoute()).pipe(
        Effect.provide(
          stubModel([{ title: "Pricing Page Launch" }, { title: "Pricing page launch" }], seen),
        ),
      );
      const calls = yield* Ref.get(seen);

      expect(Option.flatMap(result.primary, ({ output }) => output)).toEqual(
        Option.some({ title: "Pricing page launch" }),
      );
      expect(calls.map(({ call }) => call)).toEqual(["initial", "repair"]);
      expect(calls[1]?.prompt).toContain("It is in title case; use sentence case");
      expect(
        Option.map(result.primary, ({ first, firstProblems, repaired }) => ({
          first,
          firstProblems,
          repaired,
        })),
      ).toEqual(
        Option.some({
          first: Option.some({ title: "Pricing Page Launch" }),
          firstProblems: [expect.stringContaining("It is in title case; use sentence case")],
          repaired: true,
        }),
      );
      expect(Option.flatMap(result.primary, ({ costUsd }) => costUsd)).toEqual(Option.some(0.002));
    }),
  );

  it.effect("gives up after one repair and keeps the problems", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const result = yield* run(titleRoute()).pipe(
        Effect.provide(stubModel([{ title: "Too Long Title Case" }, { nonsense: true }], seen)),
      );

      expect(
        Option.map(result.primary, ({ output, problems, last }) => ({ output, problems, last })),
      ).toEqual(
        Option.some({
          output: Option.none(),
          problems: [MALFORMED_ANSWER],
          last: Option.some({ title: "Too Long Title Case" }),
        }),
      );
      expect((yield* Ref.get(seen)).length).toBe(2);
    }),
  );

  it.effect("keeps the least bad answer when only tolerated problems remain", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const result = yield* runCardTask({
        spec: {
          task: "line",
          schema: TitleAnswerSchema,
          prompt: "Write a line",
          promptName: "circle_chat_line",
          promptVersion: "test",
          validate: () => ["It repeats the title"],
          lenient: { problems: ["It repeats the title"], rank: ({ title }) => title.length },
        },
        route: titleRoute(),
        context: { organizationId: "org-1", teamId: "team-1", task: "line", pass: "card" },
      }).pipe(
        Effect.provide(stubModel([{ title: "A longer first answer" }, { title: "Shorter" }], seen)),
      );

      expect(
        Option.map(result.primary, ({ output, problems, repaired }) => ({
          output,
          problems,
          repaired,
        })),
      ).toEqual(
        Option.some({
          output: Option.some({ title: "Shorter" }),
          problems: ["It repeats the title"],
          repaired: true,
        }),
      );
    }),
  );

  it.effect("falls back past an unconfigured trained model and reports an unavailable shadow", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const ml = {
        provider: "reintersect-ml" as const,
        model: "reintersect-ml/title",
        reasoning: "low" as const,
      };

      const result = yield* run(titleRoute({ primary: ml, shadow: Option.some(ml) })).pipe(
        Effect.provide(stubModel([{ title: "Pricing page launch" }], seen)),
      );

      expect(
        Option.map(result.primary, ({ route, fallbackReason }) => ({ route, fallbackReason })),
      ).toEqual(
        Option.some({
          route: DEFAULT_TASK_ROUTES.title,
          fallbackReason: Option.some("reintersect-ml_unavailable"),
        }),
      );
      expect(result.shadow).toEqual(Option.some({ _tag: "Unavailable", route: ml }));
    }),
  );
});
