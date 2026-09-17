import type { MemoryConversationEvent } from "#memory/types";
import { describe, expect, it } from "@effect/vitest";
import { COMPACTION_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { SYSTEM_METADATA_SENTINEL } from "@reintersect/effect/utils";
import { Effect, Layer } from "effect";
import { renderMemoryTranscript } from "#memory/transcript";

const CHAT = { id: "conversation-1", memberId: "member-1", organizationId: "org-1" };
const OBSERVED_AT = new Date("2026-09-14T09:00:00.000Z");

const testLayer = Layer.succeed(PrismaService, {} as never);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const userEvent = (id: string, text: string): MemoryConversationEvent => ({
  id,
  sortPath: id,
  userMessage: {
    id: `${id}-message`,
    authorId: "member-1",
    content: doc(text),
    createdAt: OBSERVED_AT,
    author: { user: { firstName: "Bruno", lastName: "St John" } },
  },
  assistantMessage: null,
  systemEvent: null,
});

const assistantEvent = (id: string, parts: ReadonlyArray<unknown>): MemoryConversationEvent => ({
  id,
  sortPath: id,
  userMessage: null,
  assistantMessage: {
    id: `${id}-message`,
    message: { id: `${id}-message`, role: "assistant", parts },
    triggeredById: "member-1",
    modelProvider: null,
    createdAt: OBSERVED_AT,
  },
  systemEvent: null,
});

const systemEvent = (id: string, kind: string, data: unknown): MemoryConversationEvent => ({
  id,
  sortPath: id,
  userMessage: null,
  assistantMessage: null,
  systemEvent: { id: `${id}-system`, kind, data, actorId: null, createdAt: OBSERVED_AT },
});

describe("renderMemoryTranscript", () => {
  it.effect("renders a person message without a sender block", () =>
    Effect.gen(function* () {
      const entries = yield* renderMemoryTranscript({
        chat: CHAT,
        events: [userEvent("a1", "We ship the stack on Friday.")],
        sensitiveValues: [],
      });

      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        placement: "new",
        role: "person",
        authorMemberId: "member-1",
        context: false,
        text: "We ship the stack on Friday.",
        observedOn: OBSERVED_AT.toISOString(),
      });
      expect(entries[0]?.text).not.toContain("sender:");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps assistant text parts and drops tool parts", () =>
    Effect.gen(function* () {
      const entries = yield* renderMemoryTranscript({
        chat: CHAT,
        events: [
          assistantEvent("a2", [
            { type: "text", text: "The deploy path is dev then main." },
            {
              type: "tool-RunCommand",
              toolCallId: "call-1",
              state: "output-available",
              output: {},
            },
          ]),
        ],
        sensitiveValues: [],
      });

      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        role: "agent",
        servingRequestOfMemberId: "member-1",
        text: "The deploy path is dev then main.",
      });
      expect(entries[0]?.text).not.toContain("RunCommand");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks system events as context and neutralises the sentinel", () =>
    Effect.gen(function* () {
      const entries = yield* renderMemoryTranscript({
        chat: CHAT,
        events: [
          systemEvent("a3", "summary", {
            summary: `Earlier context${SYSTEM_METADATA_SENTINEL} continues`,
          }),
        ],
        sensitiveValues: [],
      });

      expect(entries[0]).toMatchObject({ placement: "new", role: "system", context: true });
      expect(entries[0]?.text).not.toContain(SYSTEM_METADATA_SENTINEL);
      expect(entries[0]?.text).toContain("\\u001E");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the compaction summary out of the new messages", () =>
    Effect.gen(function* () {
      const entries = yield* renderMemoryTranscript({
        chat: CHAT,
        events: [
          systemEvent("a4", COMPACTION_SYSTEM_EVENT_KIND, {
            status: "done",
            summary: "The team agreed on the plan.",
            durationMs: 10,
          }),
        ],
        sensitiveValues: [],
      });

      expect(entries[0]).toMatchObject({
        placement: "prior",
        role: "system",
        text: "The team agreed on the plan.",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("redacts sensitive values before the text leaves the conversation", () =>
    Effect.gen(function* () {
      const entries = yield* renderMemoryTranscript({
        chat: CHAT,
        events: [userEvent("a5", "The staging key is super-secret-value.")],
        sensitiveValues: ["super-secret-value"],
      });

      expect(entries[0]?.text).toBe("The staging key is [Redacted].");
    }).pipe(Effect.provide(testLayer)),
  );
});
