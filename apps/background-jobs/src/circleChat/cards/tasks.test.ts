import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import type { LoggedCardRun } from "#circleChat/cards/tasks";
import { describe, expect, it } from "@effect/vitest";
import { titleOverlap } from "@reintersect/chat-structuring/contract";
import { Effect, Layer, Option, Ref, Schema } from "effect";
import { LINE_RESTATES_TITLE, lineProblems } from "#circleChat/cards/gates";
import { CardTaskModel } from "#circleChat/cards/model";
import { runCardTask } from "#circleChat/cards/task";
import { lineWrite } from "#circleChat/cards/tasks";
import { LineAnswerSchema } from "#circleChat/prompts/cards";
import { DEFAULT_TASK_ROUTES } from "#circleChat/route/config";

type LineAnswer = typeof LineAnswerSchema.Type;

const TITLE = "Pricing page copy review";

const RESTATED = { line: "Pricing page copy is under review", show: true };

const answering = (answers: ReadonlyArray<LineAnswer>) =>
  Layer.effect(
    CardTaskModel,
    Effect.map(
      Ref.make(answers),
      (queue) =>
        new CardTaskModel({
          generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
            Ref.modify(
              queue,
              ([answer, ...rest]): readonly [LineAnswer | undefined, ReadonlyArray<LineAnswer>] => [
                answer,
                rest,
              ],
            ).pipe(
              Effect.map(
                (answer): CardModelResponse<A> => ({
                  value: Schema.decodeUnknownOption(request.schema)(answer),
                  costUsd: Option.none(),
                }),
              ),
            ),
        }),
    ),
  );

const writtenAfter = (answers: ReadonlyArray<LineAnswer>) =>
  runCardTask({
    spec: {
      task: "line",
      schema: LineAnswerSchema,
      prompt: "Write a line",
      promptName: "circle_chat_line",
      promptVersion: "test",
      validate: lineProblems(TITLE),
      lenient: {
        problems: [LINE_RESTATES_TITLE],
        rank: ({ line }) => titleOverlap(line, TITLE),
      },
    },
    route: {
      task: "line",
      primary: DEFAULT_TASK_ROUTES.line,
      shadow: Option.none(),
      fallback: DEFAULT_TASK_ROUTES.line,
    },
    context: { organizationId: "org-1", teamId: "team-1", task: "line", pass: "card" },
  }).pipe(
    Effect.map(
      (run): LoggedCardRun<LineAnswer> => ({
        task: "line",
        promptVersion: "test",
        input: {},
        run,
      }),
    ),
    Effect.map(lineWrite),
    Effect.provide(answering(answers)),
  );

describe("lineWrite", () => {
  it.effect("keeps the model's show for a line that passes every check", () =>
    Effect.gen(function* () {
      expect(
        yield* writtenAfter([
          { line: "Theo signs it off tonight, then Mara ships it", show: true },
        ]),
      ).toStrictEqual(
        Option.some({ text: "Theo signs it off tonight, then Mara ships it", show: true }),
      );
      expect(
        yield* writtenAfter([
          { line: "Theo signs it off tonight, then Mara ships it", show: false },
        ]),
      ).toStrictEqual(
        Option.some({ text: "Theo signs it off tonight, then Mara ships it", show: false }),
      );
    }),
  );

  it.effect("keeps the model's show for a repaired line that no longer restates the title", () =>
    Effect.gen(function* () {
      expect(
        yield* writtenAfter([
          RESTATED,
          { line: "Theo owns the sign off, due tonight", show: true },
        ]),
      ).toStrictEqual(Option.some({ text: "Theo owns the sign off, due tonight", show: true }));
    }),
  );

  it.effect("never shows a line kept only because restating the title is tolerated", () =>
    Effect.gen(function* () {
      expect(yield* writtenAfter([RESTATED, RESTATED])).toStrictEqual(
        Option.some({ text: RESTATED.line, show: false }),
      );
    }),
  );
});
