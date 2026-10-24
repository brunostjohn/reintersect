import type { ModelDetails } from "@reintersect/effect/schema";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { CredentialOwner } from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { UserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";

const captured = vi.hoisted(() => ({
  claudeCode: undefined as Record<string, unknown> | undefined,
  codex: undefined as Record<string, unknown> | undefined,
}));

vi.mock("@reintersect/effect/ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/effect/ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    createClaudeCode: (owner: CredentialOwner, options: Record<string, unknown>) =>
      EffectRuntime.sync(() => {
        captured.claudeCode = { owner, ...options };

        return (modelId: string) => `anthropic:${modelId}`;
      }),
    createCodex: (owner: CredentialOwner, options: Record<string, unknown>) =>
      EffectRuntime.sync(() => {
        captured.codex = { owner, ...options };

        return (modelId: string) => `codex:${modelId}`;
      }),
  };
});

const { normalizeResponsesBody } = await import("@reintersect/effect/ai");
const { subscriptionAdapter } = await import("./adapter");

const INSTRUCTIONS = "Extract the memories from this conversation.";

const CLAUDE_MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-opus-5-5",
  displayName: "Claude Opus 5.5",
  contextWindow: 1_000_000,
  maxOutputTokens: 128_000,
  reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
};

const CODEX_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.6-luna",
  displayName: "GPT-5.6-Luna",
  maxOutputTokens: 128_000,
  reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
};

const MEMBER = CredentialOwner.User({ userId: "usr_1" });

const WORKSPACE = CredentialOwner.Workspace({ organizationId: "org_1" });

const RuntimeStub = Layer.mergeAll(
  Layer.succeed(RedisClientService, {} as never),
  KeyValueStore.layerMemory,
  UserModelCredentialsTestLayer,
);

describe("subscriptionAdapter", () => {
  it.effect("asks Claude Code for native structured output", () =>
    Effect.gen(function* () {
      const settings = yield* subscriptionAdapter({
        instructions: INSTRUCTIONS,
        model: CLAUDE_MODEL,
        modelProvider: ModelProvider.AnthropicClaudeCode,
        reasoningEffort: "low",
        owner: MEMBER,
        accountId: Option.none(),
      });

      expect(settings.providerOptions.anthropic).toStrictEqual({
        structuredOutputMode: "outputFormat",
      });
      expect(settings.maxOutputTokens).toBe(CLAUDE_MODEL.maxOutputTokens);
      expect(settings.instructions).toBe(INSTRUCTIONS);
      expect(settings.reasoning).toBe("low");
      expect(settings.model).toBe(`anthropic:${CLAUDE_MODEL.id}`);
    }).pipe(Effect.provide(RuntimeStub)),
  );

  it.effect("preserves native max effort alongside Claude structured output", () =>
    Effect.gen(function* () {
      const settings = yield* subscriptionAdapter({
        instructions: INSTRUCTIONS,
        model: CLAUDE_MODEL,
        modelProvider: ModelProvider.AnthropicClaudeCode,
        reasoningEffort: "max",
        owner: MEMBER,
        accountId: Option.none(),
      });

      expect(settings.reasoning).toBeUndefined();
      expect(settings.providerOptions.anthropic).toStrictEqual({
        structuredOutputMode: "outputFormat",
        effort: "max",
        thinking: { type: "adaptive" },
      });
      expect(settings.maxOutputTokens).toBe(CLAUDE_MODEL.maxOutputTokens);
    }).pipe(Effect.provide(RuntimeStub)),
  );

  it.effect("routes the Codex instructions and effort through the adapter", () =>
    Effect.gen(function* () {
      const settings = yield* subscriptionAdapter({
        instructions: INSTRUCTIONS,
        model: CODEX_MODEL,
        modelProvider: ModelProvider.OpenAICodex,
        reasoningEffort: "max",
        owner: MEMBER,
        accountId: Option.none(),
      });

      expect(captured.codex).toStrictEqual({
        owner: MEMBER,
        instructions: INSTRUCTIONS,
        reasoningEffort: "max",
        reasoningSummary: "auto",
        model: CODEX_MODEL,
      });
      expect(settings.instructions).toBeUndefined();
      expect(settings.reasoning).toBeUndefined();
      expect(settings.providerOptions).toStrictEqual({ openai: { strictJsonSchema: false } });
      expect(settings.maxOutputTokens).toBe(CODEX_MODEL.maxOutputTokens);
      expect(settings.model).toBe(`codex:${CODEX_MODEL.id}`);
    }).pipe(Effect.provide(RuntimeStub)),
  );

  it.effect("passes a member's own subscription without pinning an account", () =>
    Effect.gen(function* () {
      yield* subscriptionAdapter({
        instructions: INSTRUCTIONS,
        model: CLAUDE_MODEL,
        modelProvider: ModelProvider.AnthropicClaudeCode,
        reasoningEffort: "medium",
        owner: MEMBER,
        accountId: Option.none(),
      });

      expect(captured.claudeCode?.owner).toStrictEqual(MEMBER);
      expect(captured.claudeCode).not.toHaveProperty("accountId");
    }).pipe(Effect.provide(RuntimeStub)),
  );

  it.effect("pins the workspace account it was given on Claude Code and Codex", () =>
    Effect.gen(function* () {
      yield* subscriptionAdapter({
        instructions: INSTRUCTIONS,
        model: CLAUDE_MODEL,
        modelProvider: ModelProvider.AnthropicClaudeCode,
        reasoningEffort: "medium",
        owner: WORKSPACE,
        accountId: Option.some("acct_pool_1"),
      });
      yield* subscriptionAdapter({
        instructions: INSTRUCTIONS,
        model: CODEX_MODEL,
        modelProvider: ModelProvider.OpenAICodex,
        reasoningEffort: "medium",
        owner: WORKSPACE,
        accountId: Option.some("acct_pool_2"),
      });

      expect(captured.claudeCode).toMatchObject({ owner: WORKSPACE, accountId: "acct_pool_1" });
      expect(captured.codex).toMatchObject({ owner: WORKSPACE, accountId: "acct_pool_2" });
    }).pipe(Effect.provide(RuntimeStub)),
  );

  it("keeps the structured output format on the normalized Codex body", () => {
    const format = {
      type: "json_schema",
      name: "MemoryExtraction",
      strict: false,
      schema: { type: "object", properties: {}, additionalProperties: false },
    };

    const body = normalizeResponsesBody(
      { model: CODEX_MODEL.id, text: { format }, max_output_tokens: 4096 },
      {
        instructions: INSTRUCTIONS,
        reasoningEffort: "low",
        reasoningSummary: "auto",
        model: CODEX_MODEL,
      },
    );

    expect(body.text).toMatchObject({ format });
    expect(body).not.toHaveProperty("max_output_tokens");
  });
});
