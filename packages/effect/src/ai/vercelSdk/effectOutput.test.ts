import { describe, expect, it } from "@effect/vitest";
import { Effect, JSONSchema, Schema } from "effect";
import { OpenRouterModels, OpenRouterModelsTest } from "#ai/openRouter";
import { generateText } from "#ai/vercelSdk/generateText";
import { decodeEffectOutput, effectObjectOutput, ModelOutputDecodeError } from "./effectOutput";

const StorySummary = Schema.Struct({
  title: Schema.String.annotations({ description: "The story title." }),
  beats: Schema.Array(Schema.String).annotations({ description: "The story beats in order." }),
  publishedAt: Schema.DateFromString.annotations({ description: "When the story was published." }),
});

const jsonCompletion = (content: unknown) => ({
  id: "gen-1",
  model: "openai/gpt-6.1-sol",
  provider: "OpenAI",
  choices: [
    {
      index: 0,
      message: { role: "assistant", content: JSON.stringify(content) },
      finish_reason: "stop",
    },
  ],
  usage: { prompt_tokens: 30, completion_tokens: 12, total_tokens: 42 },
});

const stubOpenRouter = (completion: object) => {
  const bodies: Array<unknown> = [];

  const fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      bodies.push(await new Request(input, init).json());

      return Response.json(completion);
    },
    { preconnect: () => undefined },
  );

  return { bodies, fetch };
};

const summarize = Effect.gen(function* () {
  const model = yield* OpenRouterModels.languageModel({ model: "openai/gpt-6.1-sol" });

  const { output } = yield* generateText({
    model,
    prompt: "Summarize the story.",
    output: effectObjectOutput(StorySummary),
    maxRetries: 0,
  });

  return yield* decodeEffectOutput(StorySummary)(output);
});

describe("effectObjectOutput", () => {
  it.effect("requests the Effect JSON schema and decodes the reply into the schema type", () => {
    const stub = stubOpenRouter(
      jsonCompletion({
        title: "Launch week",
        beats: ["Kickoff", "Ship"],
        publishedAt: "2026-10-01T09:00:00.000Z",
      }),
    );

    return Effect.gen(function* () {
      const summary = yield* summarize;

      expect(summary).toStrictEqual({
        title: "Launch week",
        beats: ["Kickoff", "Ship"],
        publishedAt: new Date("2026-10-01T09:00:00.000Z"),
      });
      expect(stub.bodies[0]).toMatchObject({
        response_format: {
          type: "json_schema",
          json_schema: { schema: JSONSchema.make(StorySummary) },
        },
      });
    }).pipe(Effect.provide(OpenRouterModelsTest(stub.fetch)));
  });

  it.effect("fails with ModelOutputDecodeError when the reply does not match the schema", () => {
    const stub = stubOpenRouter(jsonCompletion({ title: 42, beats: "Kickoff" }));

    return Effect.gen(function* () {
      const error = yield* Effect.flip(summarize);

      expect(error).toBeInstanceOf(ModelOutputDecodeError);
      expect(error._tag).toBe("ModelOutputDecodeError");
      expect(error).toMatchObject({ issues: expect.stringContaining("title") });
    }).pipe(Effect.provide(OpenRouterModelsTest(stub.fetch)));
  });
});
