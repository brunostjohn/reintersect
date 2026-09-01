import type { EventMessage } from "posthog-node";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { aiServerMutators } from "#mutations/server/ai/index";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

interface SeedTurnOptions {
  readonly traceId?: string | undefined;
}

const seedTurn = Effect.fn("test.seedTurn")(function* ({ traceId }: SeedTurnOptions = {}) {
  const db = yield* PrismaService;
  const conversationId = createId();
  const userMessageId = createId();
  const assistantMessageId = createId();
  const userEventId = createUlid(Date.now());
  const assistantEventId = createUlid(Date.now() + 1);

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
      eventCount: 2,
      messageCount: 2,
    },
  });

  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: userMessageId,
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: userEventId, conversationId, sortPath: userEventId, userMessageId },
  });

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: assistantMessageId,
      conversationId,
      message: {
        id: assistantMessageId,
        role: "assistant",
        parts: [],
        ...(traceId === undefined ? {} : { metadata: { traceId } }),
      },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: {
      id: assistantEventId,
      conversationId,
      sortPath: assistantEventId,
      assistantMessageId,
    },
  });

  return { conversationId, assistantMessageId };
});

interface SeededTurn {
  readonly conversationId: string;
  readonly assistantMessageId: string;
}

const feedbackArgs = (turn: SeededTurn, reason: string | null) => ({
  id: createId(),
  conversationId: turn.conversationId,
  assistantMessageId: turn.assistantMessageId,
  rating: "Up" as const,
  reason,
});

const eventNamed = (events: ReadonlyArray<EventMessage>, name: string) =>
  events.find((event) => event.event === name);

const withServerDeps = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.provide(createServerTestLayer({ seed: true })),
    Effect.withConfigProvider(MockConfigProvider),
  );

describe("[zero.server] ai.setMessageFeedback", () => {
  it.effect("links product and native feedback events to the assistant message's trace", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const turn = yield* seedTurn({ traceId: "stream-1" });

      yield* runMutator(aiServerMutators.setMessageFeedback, {
        args: feedbackArgs(turn, "Nice"),
        ctx: brunoContext,
      });

      const events = yield* posthog.getCapturedEvents;

      expect(eventNamed(events, "agent_message_feedback")).toMatchObject({
        distinctId: BRUNO_USER_ID,
        properties: {
          conversation_id: turn.conversationId,
          message_id: turn.assistantMessageId,
          rating: "Up",
          reason: "Nice",
          $ai_trace_id: "stream-1",
        },
      });
      expect(eventNamed(events, "$ai_metric")).toMatchObject({
        distinctId: BRUNO_USER_ID,
        groups: { company: REINTERSECT_ORG_ID },
        properties: {
          $ai_trace_id: "stream-1",
          $ai_session_id: turn.conversationId,
          $ai_metric_name: "rating",
          $ai_metric_value: "up",
          conversation_id: turn.conversationId,
          message_id: turn.assistantMessageId,
          member_id: BRUNO_MEMBER_ID,
          workspace_id: REINTERSECT_ORG_ID,
        },
      });
      expect(eventNamed(events, "$ai_feedback")).toMatchObject({
        properties: { $ai_trace_id: "stream-1", $ai_feedback_text: "Nice" },
      });
    }).pipe(withServerDeps),
  );

  it.effect("omits the feedback text event when no reason was given", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const turn = yield* seedTurn({ traceId: "stream-1" });

      yield* runMutator(aiServerMutators.setMessageFeedback, {
        args: feedbackArgs(turn, null),
        ctx: brunoContext,
      });

      const events = yield* posthog.getCapturedEvents;

      expect(eventNamed(events, "$ai_metric")).toBeDefined();
      expect(eventNamed(events, "$ai_feedback")).toBeUndefined();
    }).pipe(withServerDeps),
  );

  it.effect("keeps the product event and skips native events without a trace id", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const turn = yield* seedTurn();

      yield* runMutator(aiServerMutators.setMessageFeedback, {
        args: feedbackArgs(turn, "Nice"),
        ctx: brunoContext,
      });

      const events = yield* posthog.getCapturedEvents;
      const feedback = eventNamed(events, "agent_message_feedback");

      expect(feedback).toBeDefined();
      expect(feedback?.properties).not.toHaveProperty("$ai_trace_id");
      expect(eventNamed(events, "$ai_metric")).toBeUndefined();
      expect(eventNamed(events, "$ai_feedback")).toBeUndefined();
    }).pipe(withServerDeps),
  );
});

describe("[zero.server] ai.clearMessageFeedback", () => {
  it.effect("carries the trace id on the cleared event", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const turn = yield* seedTurn({ traceId: "stream-1" });
      const args = feedbackArgs(turn, null);

      yield* runMutator(aiServerMutators.setMessageFeedback, { args, ctx: brunoContext });
      yield* runMutator(aiServerMutators.clearMessageFeedback, {
        args: { id: args.id },
        ctx: brunoContext,
      });

      const events = yield* posthog.getCapturedEvents;

      expect(eventNamed(events, "agent_message_feedback_cleared")).toMatchObject({
        properties: {
          conversation_id: turn.conversationId,
          message_id: turn.assistantMessageId,
          $ai_trace_id: "stream-1",
        },
      });
    }).pipe(withServerDeps),
  );
});
