import type { ConversationEventWithRelations } from "#ai/eventsToModelMessages";
import { describe, expect, it } from "@effect/vitest";
import { COMPACTION_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { PosthogTest, PosthogTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { eventsToModelMessages } from "#ai/eventsToModelMessages";

const CHAT = {
  id: "conversation-1",
  memberId: "member-1",
  organizationId: "org-1",
  hasMultipleParticipants: false,
};

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const SECRET_TEXT = "the merger closes on the fourteenth";

const layer = AnalyticsService.Default.pipe(
  Layer.provideMerge(PosthogTestLayer),
  Layer.merge(Layer.succeed(PrismaService, {} as never)),
);

const userEvent = (id: string, text: string): ConversationEventWithRelations => ({
  id,
  sortPath: id,
  userMessage: {
    id: `${id}-message`,
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
    author: { user: { firstName: "Ada", lastName: "Lovelace" } },
    attachments: [],
  },
  assistantMessage: null,
  systemEvent: null,
});

const assistantEvent = (id: string, message: unknown): ConversationEventWithRelations => ({
  id,
  sortPath: id,
  userMessage: null,
  assistantMessage: { id: `${id}-message`, message },
  systemEvent: null,
});

const systemEvent = (id: string, data: unknown): ConversationEventWithRelations => ({
  id,
  sortPath: id,
  userMessage: null,
  assistantMessage: null,
  systemEvent: {
    id: `${id}-system`,
    kind: COMPACTION_SYSTEM_EVENT_KIND,
    data,
    actorId: null,
    createdAt: new Date(1_700_000_000_000),
  },
});

const validReply = {
  id: "assistant-ok",
  role: "assistant",
  parts: [{ type: "text", text: "Sorted." }],
};

const load = (events: readonly ConversationEventWithRelations[]) =>
  eventsToModelMessages({ chat: CHAT, events, loadPurpose: "generation", user: USER });

const skipEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  return (yield* posthog.getCapturedEvents).filter(
    ({ event }) => event === "agent_history_event_skipped",
  );
});

describe("eventsToModelMessages", () => {
  it.effect("keeps a valid history exactly as it was", () =>
    Effect.gen(function* () {
      const { uiMessages } = yield* load([
        userEvent("event-1", "Sort my inbox"),
        assistantEvent("event-2", validReply),
      ]);

      expect(uiMessages).toHaveLength(2);
      expect(uiMessages[1]).toMatchObject({ id: "assistant-ok", role: "assistant" });
      expect(yield* skipEvents).toHaveLength(0);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("skips an assistant row whose parts are empty", () =>
    Effect.gen(function* () {
      const { uiMessages } = yield* load([
        userEvent("event-1", "first"),
        assistantEvent("event-2", { id: "assistant-broken", role: "assistant", parts: [] }),
        userEvent("event-3", "second"),
      ]);

      expect(uiMessages).toHaveLength(1);
      expect(JSON.stringify(uiMessages)).toContain("first");
      expect(JSON.stringify(uiMessages)).toContain("second");
      expect(yield* skipEvents).toHaveLength(1);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("merges the user turns around a structurally invalid reply", () =>
    Effect.gen(function* () {
      const { uiMessages, modelMessages } = yield* load([
        userEvent("event-1", "first"),
        assistantEvent("event-2", {
          id: "assistant-broken",
          role: "assistant",
          parts: [{ type: "text", note: SECRET_TEXT }],
        }),
        userEvent("event-3", "second"),
      ]);

      expect(uiMessages).toHaveLength(1);
      expect(modelMessages).toHaveLength(1);
      expect(JSON.stringify(uiMessages)).not.toContain(SECRET_TEXT);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("captures one privacy-safe skip event per broken row", () =>
    Effect.gen(function* () {
      yield* load([
        userEvent("event-1", "first"),
        assistantEvent("event-2", {
          id: "assistant-broken",
          role: "assistant",
          parts: [{ type: "text", note: SECRET_TEXT }],
        }),
      ]);

      const [skipped] = yield* skipEvents;

      expect(skipped?.distinctId).toBe(USER.userId);
      expect(skipped?.properties).toMatchObject({
        conversation_id: CHAT.id,
        event_id: "event-2",
        event_kind: "assistant_message",
        reason: "invalid_ui_message",
        load_purpose: "generation",
        $insert_id: "agent-history-event-skipped-generation-event-2",
      });
      expect(JSON.stringify(skipped?.properties)).not.toContain(SECRET_TEXT);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("skips a system event whose stored data no longer decodes", () =>
    Effect.gen(function* () {
      const { uiMessages } = yield* load([
        userEvent("event-1", "first"),
        systemEvent("event-2", { status: "unknown-status" }),
      ]);
      const [skipped] = yield* skipEvents;

      expect(uiMessages).toHaveLength(1);
      expect(skipped?.properties).toMatchObject({
        event_id: "event-2",
        event_kind: "system_event",
        reason: "invalid_system_event_data",
        load_purpose: "generation",
      });
    }).pipe(Effect.provide(layer)),
  );

  it.effect("loads the history even when the analytics capture fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;
      const { uiMessages } = yield* load([
        userEvent("event-1", "first"),
        assistantEvent("event-2", { id: "assistant-broken", role: "assistant", parts: [] }),
      ]);

      expect(uiMessages).toHaveLength(1);
      expect(yield* posthog.getCaptureAttempts).toHaveLength(1);
      expect(yield* skipEvents).toHaveLength(0);
    }).pipe(Effect.provide(layer)),
  );
});
