import type { ReferenceContextPromptOptions } from "#referenceContext/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Effect, Exit, Layer, Redacted } from "effect";
import { vi } from "vitest";
import {
  createReferenceContextPrompt,
  REFERENCE_CONTEXT_CHAT_PROMPT_VERSION,
  REFERENCE_CONTEXT_PROMPT_VERSION,
  ReferenceContextOutputSchema,
} from "#referenceContext/contextualisePrompt";
import {
  generateReferenceContext,
  ReferenceContextGenerationError,
} from "#referenceContext/generate";

const model = vi.hoisted(() => ({
  calls: [] as Array<Record<string, unknown>>,
  answer: "succeed" as "succeed" | "fail",
}));

vi.mock("#ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("#ai")>();
  const { AiError: Errors } = await import("@effect/ai");
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    generateObject: (options: Record<string, unknown>) =>
      EffectRuntime.suspend(() => {
        model.calls.push(options);

        if (model.answer === "fail") {
          return EffectRuntime.fail(
            new Errors.UnknownError({ module: "test", method: "generate" }),
          );
        }

        return EffectRuntime.succeed({
          value: {
            decision: "write",
            reason: null,
            line: "Explains the stall Maya saw.",
            quote: null,
            memoryKey: null,
          },
          usage: {},
          costUsd: 0.0004,
        });
      }),
  };
});

const PROMPT: ReferenceContextPromptOptions = {
  circleName: "Platform",
  decisions: [],
  facts: ["site: docs.bullmq.io"],
  kindLabel: "web page",
  memories: [],
  setting: "conversation",
  sourceLabel: "docs.bullmq.io",
  text: "A job is stalled when its lock expires.",
  title: "Stalled Jobs",
  today: "2026-09-25",
  transcript: "Title: Queue stalls\n\nMaya: The digest queue stalls after deploys.",
};

const OPTIONS = {
  model: "openai/gpt-5.6-luna",
  prompt: PROMPT,
  reasoningEffort: "low" as const,
  trace: {
    authorUserId: "user_1",
    kind: "web_page" as const,
    organizationId: "org_1",
    postId: "post_1",
    provider: "web" as const,
    teamId: "team_1",
  },
};

const testLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

describe("generateReferenceContext", () => {
  it.effect("asks the model once with the assembled prompt and returns its answer", () =>
    Effect.gen(function* () {
      model.calls = [];
      model.answer = "succeed";

      const generated = yield* generateReferenceContext(OPTIONS);

      expect(model.calls).toHaveLength(1);
      expect(model.calls[0]).toMatchObject({
        model: "openai/gpt-5.6-luna",
        prompt: createReferenceContextPrompt(PROMPT),
        reasoningEffort: "low",
        schema: ReferenceContextOutputSchema,
        observability: {
          spanName: "reference_context",
          prompt: { name: "reference-context", version: REFERENCE_CONTEXT_PROMPT_VERSION },
        },
      });
      expect(generated).toStrictEqual({
        costUsd: 0.0004,
        model: "openai/gpt-5.6-luna",
        output: {
          decision: "write",
          reason: null,
          line: "Explains the stall Maya saw.",
          quote: null,
          memoryKey: null,
        },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("names the chat prompt and its own version for a chat window", () =>
    Effect.gen(function* () {
      model.calls = [];
      model.answer = "succeed";

      yield* generateReferenceContext({ ...OPTIONS, prompt: { ...PROMPT, setting: "chat" } });

      expect(model.calls[0]).toMatchObject({
        prompt: createReferenceContextPrompt({ ...PROMPT, setting: "chat" }),
        observability: {
          prompt: {
            name: "reference-context-chat",
            version: REFERENCE_CONTEXT_CHAT_PROMPT_VERSION,
          },
        },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails with a generation error when the model call fails", () =>
    Effect.gen(function* () {
      model.calls = [];
      model.answer = "fail";

      const exit = yield* Effect.exit(generateReferenceContext(OPTIONS));

      expect(exit).toStrictEqual(Exit.fail(new ReferenceContextGenerationError()));
    }).pipe(Effect.provide(testLayer)),
  );
});
