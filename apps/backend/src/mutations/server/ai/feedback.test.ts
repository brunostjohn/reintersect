import type { AgentMessageFeedbackRating } from "@reintersect/effect/schema";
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
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { ConfigProvider, Effect } from "effect";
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

const SURVEY_ID = "0192f6a4-6a1e-7000-8000-0f2b9c3d4e5f";

const surveyConfigProvider = (surveyId: string) =>
  ConfigProvider.fromMap(new Map([["POSTHOG_AI_FEEDBACK_SURVEY_ID", surveyId]])).pipe(
    ConfigProvider.orElse(() => MockConfigProvider),
  );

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
      state: { create: { eventCount: 2, messageCount: 2 } },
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

interface FeedbackArgsOptions {
  readonly id?: string;
  readonly rating: AgentMessageFeedbackRating;
  readonly reason: string | null;
}

const feedbackArgs = (
  turn: SeededTurn,
  { id = createId(), rating, reason }: FeedbackArgsOptions,
) => ({
  id,
  conversationId: turn.conversationId,
  assistantMessageId: turn.assistantMessageId,
  rating,
  reason,
});

const eventNamed = (events: ReadonlyArray<EventMessage>, name: string) =>
  events.find((event) => event.event === name);

const eventsNamed = (events: ReadonlyArray<EventMessage>, name: string) =>
  events.filter((event) => event.event === name);

const withServerDeps =
  (configProvider: ConfigProvider.ConfigProvider = MockConfigProvider) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.withConfigProvider(configProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    );

describe("[zero.server] ai.setMessageFeedback", () => {
  it.effect("captures a completed thumbs survey response on the assistant message's trace", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const turn = yield* seedTurn({ traceId: "stream-1" });
      const args = feedbackArgs(turn, { rating: "Up", reason: null });

      yield* runMutator(aiServerMutators.setMessageFeedback, { args, ctx: brunoContext });

      const events = yield* posthog.getCapturedEvents;
      const survey = eventNamed(events, "survey sent");

      expect(eventNamed(events, "agent_message_feedback")).toMatchObject({
        distinctId: BRUNO_USER_ID,
        properties: {
          conversation_id: turn.conversationId,
          message_id: turn.assistantMessageId,
          rating: "Up",
          $ai_trace_id: "stream-1",
        },
      });
      expect(survey).toMatchObject({
        distinctId: BRUNO_USER_ID,
        groups: { organization: REINTERSECT_ORG_ID },
        properties: {
          $survey_id: SURVEY_ID,
          $survey_submission_id: args.id,
          $survey_completed: true,
          $survey_response: "1",
          $ai_trace_id: "stream-1",
          $ai_session_id: turn.conversationId,
          conversation_id: turn.conversationId,
          message_id: turn.assistantMessageId,
          member_id: BRUNO_MEMBER_ID,
          workspace_id: REINTERSECT_ORG_ID,
        },
      });
      expect(survey?.properties).not.toHaveProperty("$survey_response_1");
      expect(eventNamed(events, "$ai_metric")).toBeUndefined();
      expect(eventNamed(events, "$ai_feedback")).toBeUndefined();
    }).pipe(withServerDeps(surveyConfigProvider(SURVEY_ID))),
  );

  it.effect("re-sends the thumbs answer with the reason under the same submission", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const turn = yield* seedTurn({ traceId: "stream-1" });
      const id = createId();

      yield* runMutator(aiServerMutators.setMessageFeedback, {
        args: feedbackArgs(turn, { id, rating: "Down", reason: null }),
        ctx: brunoContext,
      });
      yield* runMutator(aiServerMutators.setMessageFeedback, {
        args: feedbackArgs(turn, { id, rating: "Down", reason: "Hallucinated the API" }),
        ctx: brunoContext,
      });

      const surveys = eventsNamed(yield* posthog.getCapturedEvents, "survey sent");

      expect(surveys).toHaveLength(2);
      expect(surveys[0]?.properties).toMatchObject({
        $survey_submission_id: id,
        $survey_response: "2",
        $survey_completed: true,
      });
      expect(surveys[0]?.properties).not.toHaveProperty("$survey_response_1");
      expect(surveys[1]?.properties).toMatchObject({
        $survey_submission_id: id,
        $survey_response: "2",
        $survey_response_1: "Hallucinated the API",
        $survey_completed: true,
      });
    }).pipe(withServerDeps(surveyConfigProvider(SURVEY_ID))),
  );

  it.effect("keeps the product event and skips the survey without a trace id", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const turn = yield* seedTurn();

      yield* runMutator(aiServerMutators.setMessageFeedback, {
        args: feedbackArgs(turn, { rating: "Up", reason: "Nice" }),
        ctx: brunoContext,
      });

      const events = yield* posthog.getCapturedEvents;
      const feedback = eventNamed(events, "agent_message_feedback");

      expect(feedback?.properties).toMatchObject({ has_reason: true });
      expect(feedback?.properties).not.toHaveProperty("reason");
      expect(feedback?.properties).not.toHaveProperty("$ai_trace_id");
      expect(eventNamed(events, "survey sent")).toBeUndefined();
    }).pipe(withServerDeps(surveyConfigProvider(SURVEY_ID))),
  );

  it.effect("skips the survey when no survey id is configured", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const turn = yield* seedTurn({ traceId: "stream-1" });

      yield* runMutator(aiServerMutators.setMessageFeedback, {
        args: feedbackArgs(turn, { rating: "Up", reason: null }),
        ctx: brunoContext,
      });

      const events = yield* posthog.getCapturedEvents;

      expect(eventNamed(events, "agent_message_feedback")?.properties).toMatchObject({
        $ai_trace_id: "stream-1",
      });
      expect(eventNamed(events, "survey sent")).toBeUndefined();
    }).pipe(withServerDeps()),
  );

  it.effect("ignores a malformed survey id without failing the mutation", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const turn = yield* seedTurn({ traceId: "stream-1" });

      yield* runMutator(aiServerMutators.setMessageFeedback, {
        args: feedbackArgs(turn, { rating: "Down", reason: null }),
        ctx: brunoContext,
      });

      const events = yield* posthog.getCapturedEvents;

      expect(eventNamed(events, "agent_message_feedback")).toBeDefined();
      expect(eventNamed(events, "survey sent")).toBeUndefined();
    }).pipe(withServerDeps(surveyConfigProvider("not-a-uuid"))),
  );
});

describe("[zero.server] ai.clearMessageFeedback", () => {
  it.effect("carries the trace id on the cleared event without a survey retraction", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const turn = yield* seedTurn({ traceId: "stream-1" });
      const args = feedbackArgs(turn, { rating: "Up", reason: null });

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
      expect(eventsNamed(events, "survey sent")).toHaveLength(1);
    }).pipe(withServerDeps(surveyConfigProvider(SURVEY_ID))),
  );
});
