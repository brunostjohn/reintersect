import { describe, expect, it } from "@effect/vitest";
import { Either, Option, Schema } from "effect";
import {
  AGENT_CAPABILITIES,
  ConversationTypeSchema,
  conversationTypeAllowsProvider,
  HARNESS_MODEL_PROVIDER,
  lockedModelProvider,
} from "./conversationType";

const decodeEither = Schema.decodeUnknownEither(ConversationTypeSchema);

describe("ConversationTypeSchema", () => {
  it("decodes every agent kind", () => {
    expect(decodeEither("reintersect")).toStrictEqual(Either.right("reintersect"));
    expect(decodeEither("claudeCode")).toStrictEqual(Either.right("claudeCode"));
    expect(decodeEither("codex")).toStrictEqual(Either.right("codex"));
  });

  it("rejects an unknown agent kind", () => {
    expect(Either.isLeft(decodeEither("cursor"))).toBe(true);
  });
});

describe("lockedModelProvider", () => {
  it("leaves the Reintersect agent free to use any provider", () => {
    expect(lockedModelProvider("reintersect")).toStrictEqual(Option.none());
  });

  it("locks each harness to its own provider", () => {
    expect(lockedModelProvider("claudeCode")).toStrictEqual(Option.some("AnthropicClaudeCode"));
    expect(lockedModelProvider("codex")).toStrictEqual(Option.some("OpenAICodex"));
    expect(HARNESS_MODEL_PROVIDER).toStrictEqual({
      claudeCode: "AnthropicClaudeCode",
      codex: "OpenAICodex",
    });
  });
});

describe("conversationTypeAllowsProvider", () => {
  it("allows both providers for the Reintersect agent", () => {
    expect(conversationTypeAllowsProvider("reintersect", "AnthropicClaudeCode")).toBe(true);
    expect(conversationTypeAllowsProvider("reintersect", "OpenAICodex")).toBe(true);
  });

  it("allows only Anthropic models for Claude Code", () => {
    expect(conversationTypeAllowsProvider("claudeCode", "AnthropicClaudeCode")).toBe(true);
    expect(conversationTypeAllowsProvider("claudeCode", "OpenAICodex")).toBe(false);
  });

  it("allows only OpenAI models for Codex", () => {
    expect(conversationTypeAllowsProvider("codex", "OpenAICodex")).toBe(true);
    expect(conversationTypeAllowsProvider("codex", "AnthropicClaudeCode")).toBe(false);
  });
});

describe("AGENT_CAPABILITIES", () => {
  it("describes what each agent supports", () => {
    expect(AGENT_CAPABILITIES).toStrictEqual({
      reintersect: {
        edit: true,
        regenerate: true,
        compact: true,
        steer: true,
        copy: true,
        subagents: false,
        activity: true,
      },
      claudeCode: {
        edit: false,
        regenerate: false,
        compact: true,
        steer: true,
        copy: false,
        subagents: true,
        activity: true,
      },
      codex: {
        edit: false,
        regenerate: false,
        compact: false,
        steer: true,
        copy: false,
        subagents: false,
        activity: false,
      },
    });
  });
});
