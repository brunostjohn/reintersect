import { describe, expect, it } from "@effect/vitest";
import { generateText, OpenRouterModels, tool } from "@reintersect/effect/ai";
import { CredentialOwner } from "@reintersect/effect/services";
import { isStepCount } from "ai";
import { Context, Effect, Option, Runtime, Schema } from "effect";
import {
  addCostUsd,
  routeCostUsd,
  SUBSCRIPTION_CALL_COST_USD,
  stepsCostUsd,
} from "#stories/model/cost";
import { openRouterStoryRoute, STORY_FRONTIER_MODEL } from "#stories/model/routes";
import { openRouterText, scriptedOpenRouter } from "#stories/task/testFixtures";

const lookupStory = tool({
  description: "Look up a story by id.",
  inputSchema: Schema.Struct({
    storyId: Schema.String.annotations({ description: "The story id." }),
  }),
  runtime: Runtime.defaultRuntime,
  execute: ({ storyId }) => Effect.succeed({ storyId, title: "Launch week" }),
});

const toolCallStep = (costUsd: number) =>
  Response.json({
    id: "gen-tool",
    model: "openai/gpt-6.1-sol",
    provider: "OpenAI",
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content: null,
          tool_calls: [
            {
              id: "call_1",
              type: "function",
              function: { name: "lookupStory", arguments: JSON.stringify({ storyId: "s1" }) },
            },
          ],
        },
        finish_reason: "tool_calls",
      },
    ],
    usage: { prompt_tokens: 40, completion_tokens: 8, total_tokens: 48, cost: costUsd },
  });

describe("stepsCostUsd", () => {
  it.effect("sums the OpenRouter cost of every step, not only the last one", () => {
    const openRouter = scriptedOpenRouter((_, index) =>
      index === 0 ? toolCallStep(0.25) : openRouterText("Launch week.", 0.5),
    );

    return Effect.gen(function* () {
      const models = yield* OpenRouterModels;

      const result = yield* generateText({
        model: models.languageModel({ model: "openai/gpt-6.1-sol" }),
        prompt: "What is story s1 called?",
        tools: { lookupStory },
        stopWhen: isStepCount(2),
        maxRetries: 0,
      });

      expect(result.steps).toHaveLength(2);
      expect(stepsCostUsd(result.steps)).toStrictEqual(Option.some(0.75));
    }).pipe(Effect.provide(openRouter.layer));
  });

  it("stays unknown when no step reports a cost", () => {
    expect(stepsCostUsd([])).toStrictEqual(Option.none());
    expect(stepsCostUsd([{ providerMetadata: undefined }, { providerMetadata: {} }])).toStrictEqual(
      Option.none(),
    );
    expect(
      stepsCostUsd([
        { providerMetadata: {} },
        { providerMetadata: { openrouter: { usage: { cost: 0.125 } } } },
      ]),
    ).toStrictEqual(Option.some(0.125));
  });
});

describe("routeCostUsd", () => {
  const steps = [{ providerMetadata: { openrouter: { usage: { cost: 0.125 } } } }];

  it("charges a subscription call nothing, with or without OpenRouter metadata", () => {
    const subscription = {
      kind: "subscription",
      model: { provider: "OpenAICodex", id: "gpt-6.1-sol", displayName: "GPT-6.1-Sol" },
      modelProvider: "OpenAICodex",
      reasoningEffort: "medium",
      services: Context.empty() as never,
      owner: CredentialOwner.User({ userId: "local-eval" }),
      accountId: Option.none(),
    } as const;

    expect(routeCostUsd(subscription, steps)).toStrictEqual(
      Option.some(SUBSCRIPTION_CALL_COST_USD),
    );
    expect(routeCostUsd(subscription, [])).toStrictEqual(Option.some(0));
  });

  it("keeps reading the OpenRouter cost on an OpenRouter route", () => {
    expect(routeCostUsd(openRouterStoryRoute(STORY_FRONTIER_MODEL, "low"), steps)).toStrictEqual(
      Option.some(0.125),
    );
    expect(routeCostUsd(openRouterStoryRoute(STORY_FRONTIER_MODEL, "low"), [])).toStrictEqual(
      Option.none(),
    );
  });
});

describe("addCostUsd", () => {
  it("adds known costs and keeps a lone known cost", () => {
    expect(addCostUsd(Option.some(0.25), Option.some(0.5))).toStrictEqual(Option.some(0.75));
    expect(addCostUsd(Option.none(), Option.some(0.5))).toStrictEqual(Option.some(0.5));
    expect(addCostUsd(Option.some(0.25), Option.none())).toStrictEqual(Option.some(0.25));
    expect(addCostUsd(Option.none(), Option.none())).toStrictEqual(Option.none());
  });
});
