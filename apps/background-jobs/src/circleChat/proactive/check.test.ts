import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import type { ProactiveContext } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Effect, Layer, Option, Ref, Schema } from "effect";
import { CardTaskModel } from "#circleChat/cards/model";
import { candidateCard } from "#circleChat/testFixtures";
import { runModelCheck, silent, speak } from "./check.ts";
import { SameTopicAnswerSchema } from "./prompts.ts";

const ORGANIZATION_ID = "org-proactive";

const CONTEXT: ProactiveContext = {
  circle: { teamId: "team-1", organizationId: ORGANIZATION_ID, kind: "chat" },
  card: {
    postId: "post-1",
    teamId: "team-1",
    titleText: "Pricing page hero",
    phase: "discussing",
    phaseChangedAtMs: 0,
    lastMessageAtMs: 0,
    revision: 1,
    decided: false,
    agreedMessageId: null,
    agreedAtMs: null,
  },
  conversation: candidateCard({ id: "post-1" }),
  requestKey: "same_topic-post-1-1970-01-01",
  nowMs: 0,
  privacy: false,
};

const stubModel = (calls: Ref.Ref<number>) =>
  Layer.succeed(
    CardTaskModel,
    new CardTaskModel({
      generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
        Ref.update(calls, (count) => count + 1).pipe(
          Effect.as<CardModelResponse<A>>({
            value: Schema.decodeUnknownOption(request.schema)({
              relation: "same",
              confidence: 0.9,
            }),
            costUsd: Option.some(0.01),
          }),
        ),
    }),
  );

const sameTopicCheck = runModelCheck({
  context: CONTEXT,
  task: "same_topic",
  input: { a: "post-1", b: "post-2" },
  schema: SameTopicAnswerSchema,
  prompt: { prefix: "Are these the same topic?", suffix: "" },
  promptVersion: "test",
  privacy: false,
  problems: () => [],
  verdict: ({ relation }) =>
    relation === "same"
      ? speak({
          text: "Design is talking about this too.",
          decisionId: Option.none(),
          relatedPostId: Option.some("post-2"),
          citations: [],
          keys: [],
        })
      : silent("rejected"),
});

const withCalls = <A, E, R>(test: (calls: Ref.Ref<number>) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make(0);

    return yield* test(calls).pipe(
      Effect.provide(Layer.merge(AiObservabilityDisabled, stubModel(calls))),
    );
  });

describe("runModelCheck", () => {
  it.effect("asks the model and keeps the check's cost on its call", () =>
    withCalls((calls) =>
      Effect.gen(function* () {
        const check = yield* sameTopicCheck;

        expect(check.verdict._tag).toBe("Speak");
        expect(check.call.costUsd).toEqual(Option.some(0.01));
        expect(yield* Ref.get(calls)).toBe(1);
      }),
    ),
  );
});
