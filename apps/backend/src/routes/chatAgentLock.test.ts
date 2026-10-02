import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { guardChatAgent } from "#routes/chatAgentLock";

const userTurn = {
  id: "user-message-1",
  role: "user",
  parts: [
    {
      type: "data-userContent",
      data: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Try that again" }] }],
      },
    },
  ],
} as AgentUIMessage;

const toolResultTurn = {
  id: "assistant-message-1",
  role: "assistant",
  parts: [{ type: "step-start" }],
} as AgentUIMessage;

const routeError = (message: string) => ({ _tag: "GenericError", message });

describe("POST /chat agent lock", () => {
  it.effect("refuses an edited or regenerated turn for an agent that cannot rewrite turns", () =>
    Effect.gen(function* () {
      const claudeCode = yield* guardChatAgent({
        conversationType: "claudeCode",
        modelProvider: "AnthropicClaudeCode",
        message: userTurn,
      }).pipe(Effect.flip);
      const codex = yield* guardChatAgent({
        conversationType: "codex",
        modelProvider: "OpenAICodex",
        message: userTurn,
      }).pipe(Effect.flip);

      expect(claudeCode).toMatchObject(
        routeError("A claudeCode conversation does not support edit."),
      );
      expect(codex).toMatchObject(routeError("A codex conversation does not support edit."));
    }),
  );

  it.effect("lets the Reintersect agent rewrite a turn with any provider", () =>
    Effect.gen(function* () {
      yield* guardChatAgent({
        conversationType: "reintersect",
        modelProvider: "AnthropicClaudeCode",
        message: userTurn,
      });
      yield* guardChatAgent({
        conversationType: "reintersect",
        modelProvider: "OpenAICodex",
        message: userTurn,
      });
    }),
  );

  it.effect("keeps client tool results working for every agent", () =>
    Effect.gen(function* () {
      yield* guardChatAgent({
        conversationType: "claudeCode",
        modelProvider: "AnthropicClaudeCode",
        message: toolResultTurn,
      });
      yield* guardChatAgent({
        conversationType: "codex",
        modelProvider: "OpenAICodex",
        message: toolResultTurn,
      });
      yield* guardChatAgent({
        conversationType: "reintersect",
        modelProvider: "OpenAICodex",
        message: toolResultTurn,
      });
    }),
  );

  it.effect("refuses a posted model from outside the conversation's agent", () =>
    Effect.gen(function* () {
      const failure = yield* guardChatAgent({
        conversationType: "codex",
        modelProvider: "AnthropicClaudeCode",
        message: toolResultTurn,
      }).pipe(Effect.flip);

      expect(failure).toMatchObject(
        routeError("A codex conversation cannot run AnthropicClaudeCode models."),
      );
    }),
  );
});
