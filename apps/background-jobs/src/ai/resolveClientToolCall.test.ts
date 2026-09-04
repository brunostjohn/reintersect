import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { resolveClientToolCall } from "./resolveClientToolCall";

const SUBJECT = { memberId: "member", orgId: "workspace", userId: "user" };
const OPTIONS = {
  chatId: "conversation",
  messageId: "message",
  toolCallId: "tool-call",
  toolName: "multiChoice" as const,
  output: { answers: [] },
  subject: SUBJECT,
};

const fixture = (failWrite = false, failCapture = false) => {
  const messages = new Map<string, AgentUIMessage>([
    [
      "message",
      {
        id: "message",
        role: "assistant",
        parts: [
          {
            type: "tool-multiChoice",
            toolCallId: "tool-call",
            state: "input-available",
            input: { questions: [] },
          },
        ],
      },
    ],
  ]);
  const captures: Array<{ subject: unknown; event: string; properties: unknown }> = [];
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversationAssistantMessage: {
        findFirst: () => Effect.sync(() => ({ message: messages.get("message") })),
        update: ({ data }: { data: { message: AgentUIMessage } }) =>
          failWrite
            ? Effect.fail("write-failed")
            : Effect.sync(() => {
                messages.set("message", data.message);
                return { updatedAt: new Date(1_700_000_000_000) };
              }),
      },
    } as unknown as PrismaService),
    Layer.succeed(AnalyticsService, {
      forSubject: (subject: unknown) => ({
        capture: (event: string, properties: unknown, options: { timestamp: Date }) =>
          failCapture
            ? Effect.die("analytics unavailable")
            : Effect.sync(() => {
                expect(messages.get("message")?.parts[0]).toMatchObject({
                  state: "output-available",
                });
                expect(options.timestamp).toEqual(new Date(1_700_000_000_000));
                captures.push({ subject, event, properties });
              }),
      }),
    } as unknown as AnalyticsService),
  );

  return { captures, layer };
};

describe("client tool resolution analytics", () => {
  it.effect("captures only a committed pending-to-resolved transition and ignores replay", () => {
    const harness = fixture();

    return Effect.gen(function* () {
      expect(Option.isSome(yield* resolveClientToolCall(OPTIONS))).toBe(true);
      expect(Option.isNone(yield* resolveClientToolCall(OPTIONS))).toBe(true);
      expect(harness.captures).toEqual([
        {
          subject: SUBJECT,
          event: "agent_client_tool_resolved",
          properties: {
            conversation_id: "conversation",
            message_id: "message",
            tool_call_id: "tool-call",
            tool_name: "multiChoice",
            resolution: "answered",
            $insert_id: "agent-client-tool-message-tool-call",
          },
        },
      ]);
    }).pipe(Effect.provide(harness.layer));
  });

  it.effect("does not capture when persistence fails", () => {
    const harness = fixture(true);

    return Effect.gen(function* () {
      yield* resolveClientToolCall(OPTIONS).pipe(Effect.exit);

      expect(harness.captures).toEqual([]);
    }).pipe(Effect.provide(harness.layer));
  });
  it.effect("keeps the committed answer when analytics fails", () => {
    const harness = fixture(false, true);

    return Effect.gen(function* () {
      expect(Option.isSome(yield* resolveClientToolCall(OPTIONS))).toBe(true);
      expect(Option.isNone(yield* resolveClientToolCall(OPTIONS))).toBe(true);
    }).pipe(Effect.provide(harness.layer));
  });
});
