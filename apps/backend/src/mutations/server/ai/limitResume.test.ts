import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  toPrismaSegmentCreate,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { createUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect, Struct } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { aiLimitResumeServerMutators } from "./limitResume.ts";

const BRUNO_CTX = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const FABIA_CTX = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const RESETS_AT_SECONDS = 4_102_444_800;

const FAILED_STREAM_ID = "stream-limited";

const limitCard = (extra: Record<string, unknown> = {}) => ({
  type: "data-agentError",
  id: "agent-error",
  data: {
    kind: "provider-usage-limit",
    phase: "failed",
    provider: "AnthropicClaudeCode",
    title: "All 2 Anthropic accounts reached their limits",
    resetsAt: RESETS_AT_SECONDS,
    attempt: 1,
    failedStreamId: FAILED_STREAM_ID,
    retryable: false,
    ...extra,
  },
});

const limitCardWithout = (field: "failedStreamId" | "resetsAt") => {
  const card = limitCard();

  return { ...card, data: Struct.omit(card.data, field) };
};

const DONE_TEXT = { type: "text", text: "Done", state: "done" } as const;

const seedLimitedReply = Effect.fn("test.seedLimitedReply")(function* (card: object) {
  const db = yield* PrismaService;

  const conversationId = createId();
  const messageId = createId();
  const eventId = createUlid(Date.now());
  const message = {
    id: messageId,
    parts: [
      { type: "text", text: "Working on it", state: "done" },
      card,
    ] as unknown[] as TranscriptPart[],
  };
  const rows = transcriptRows({
    conversationId,
    parentEvent: { id: eventId, sortPath: eventId },
    message,
    settled: true,
  });

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Limited reply",
      conversationType: "claudeCode",
      modelProvider: "AnthropicClaudeCode",
      modelId: "claude-opus-4-5",
    },
  });
  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: messageId,
      conversationId,
      ...transcriptMessageData({ message, rows, seededAt: new Date() }),
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: eventId, conversationId, sortPath: eventId, assistantMessageId: messageId },
  });
  yield* db.memberAgentConversationAssistantSegment.createMany({
    data: rows.segments.map(toPrismaSegmentCreate),
  });

  return { conversationId, messageId };
});

const seedFollowUp = Effect.fn("test.seedFollowUp")(function* (conversationId: string) {
  const db = yield* PrismaService;

  const eventId = createUlid(Date.now() + 60_000);
  const userMessage = yield* db.memberAgentConversationUserMessage.create({
    data: { conversationId, authorId: BRUNO_MEMBER_ID, content: { type: "doc", content: [] } },
    select: { id: true },
  });

  yield* db.memberAgentConversationEvent.create({
    data: { id: eventId, conversationId, sortPath: eventId, userMessageId: userMessage.id },
  });
});

const shareWithFabia = Effect.fn("test.shareWithFabia")(function* (
  conversationId: string,
  permission: "read" | "readWrite",
) {
  const db = yield* PrismaService;

  yield* db.sharedMemberToMemberAgentConversation.create({
    data: {
      id: createId(),
      conversationId,
      memberId: FABIA_MEMBER_ID,
      permission,
      grantedById: BRUNO_MEMBER_ID,
    },
  });
});

const errorSegmentPart = (messageId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberAgentConversationAssistantSegment
      .findFirstOrThrow({ where: { assistantMessageId: messageId, kind: "error" } })
      .pipe(Effect.map(({ part }) => part)),
  );

const resumeJobs = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (jobs) =>
    jobs.filter(({ jobId }) => jobId === "resume-limited-agent-turn"),
  ),
);

describe("[zero.server] ai.resumeWhenAvailable", () => {
  it.effect(
    "marks the card scheduled, queues the resume after the reset and records who asked",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const { conversationId, messageId } = yield* seedLimitedReply(limitCard());

        yield* runMutator(aiLimitResumeServerMutators.resumeWhenAvailable, {
          args: { conversationId, assistantMessageId: messageId },
          ctx: BRUNO_CTX,
        });

        const resumeAt = RESETS_AT_SECONDS * 1000 + 60_000;
        const jobs = yield* resumeJobs;
        const captured = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "agent_turn_resume_scheduled",
        );

        expect(yield* errorSegmentPart(messageId)).toMatchObject({
          data: { kind: "provider-usage-limit", nextAttemptAt: resumeAt },
        });
        expect(jobs).toHaveLength(1);
        expect(jobs[0]).toMatchObject({
          payload: {
            conversationId,
            memberId: BRUNO_MEMBER_ID,
            assistantMessageId: messageId,
            failedStreamId: FAILED_STREAM_ID,
          },
          idempotencyKey: `${conversationId}-${FAILED_STREAM_ID}`,
          options: { attempts: 3 },
        });
        expect(jobs[0]?.options.delay).toBeGreaterThan(0);
        expect(captured).toMatchObject([
          {
            distinctId: BRUNO_USER_ID,
            properties: {
              conversation_id: conversationId,
              agent_kind: "claudeCode",
              requested_by: "member",
            },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "does nothing more when the resume is already scheduled",
    Effect.fn(
      function* () {
        const { conversationId, messageId } = yield* seedLimitedReply(
          limitCard({ nextAttemptAt: 1 }),
        );

        yield* runMutator(aiLimitResumeServerMutators.resumeWhenAvailable, {
          args: { conversationId, assistantMessageId: messageId },
          ctx: BRUNO_CTX,
        });

        expect(yield* resumeJobs).toStrictEqual([]);
        expect(yield* errorSegmentPart(messageId)).toMatchObject({ data: { nextAttemptAt: 1 } });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses a member without access and a reply that isn't waiting on a limit",
    Effect.fn(
      function* () {
        const limited = yield* seedLimitedReply(limitCard());
        const plain = yield* seedLimitedReply(DONE_TEXT);

        const stranger = yield* runMutator(aiLimitResumeServerMutators.resumeWhenAvailable, {
          args: { conversationId: limited.conversationId, assistantMessageId: limited.messageId },
          ctx: FABIA_CTX,
        }).pipe(Effect.flip);
        const notLimited = yield* runMutator(aiLimitResumeServerMutators.resumeWhenAvailable, {
          args: { conversationId: plain.conversationId, assistantMessageId: plain.messageId },
          ctx: BRUNO_CTX,
        }).pipe(Effect.flip);

        expect(stranger).toMatchObject({ _tag: "NotAllowedException" });
        expect(notLimited).toMatchObject({
          _tag: "NotAllowedException",
          message: "This reply isn't waiting on a usage limit.",
        });
        expect(yield* resumeJobs).toStrictEqual([]);
        expect(yield* errorSegmentPart(limited.messageId)).not.toMatchObject({
          data: { nextAttemptAt: expect.anything() },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses a limited reply that a newer message has moved past",
    Effect.fn(
      function* () {
        const { conversationId, messageId } = yield* seedLimitedReply(limitCard());

        yield* seedFollowUp(conversationId);

        const refused = yield* runMutator(aiLimitResumeServerMutators.resumeWhenAvailable, {
          args: { conversationId, assistantMessageId: messageId },
          ctx: BRUNO_CTX,
        }).pipe(Effect.flip);

        expect(refused).toMatchObject({
          _tag: "NotAllowedException",
          message: "Only the latest reply can be resumed.",
        });
        expect(yield* resumeJobs).toStrictEqual([]);
        expect(yield* errorSegmentPart(messageId)).not.toMatchObject({
          data: { nextAttemptAt: expect.anything() },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "lets a member the chat is shared with for writing schedule the resume as themselves",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const { conversationId, messageId } = yield* seedLimitedReply(limitCard());

        yield* shareWithFabia(conversationId, "readWrite");
        yield* runMutator(aiLimitResumeServerMutators.resumeWhenAvailable, {
          args: { conversationId, assistantMessageId: messageId },
          ctx: FABIA_CTX,
        });

        const captured = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "agent_turn_resume_scheduled",
        );

        expect(yield* resumeJobs).toMatchObject([
          { payload: { conversationId, memberId: FABIA_MEMBER_ID, assistantMessageId: messageId } },
        ]);
        expect(yield* errorSegmentPart(messageId)).toMatchObject({
          data: { nextAttemptAt: RESETS_AT_SECONDS * 1000 + 60_000 },
        });
        expect(captured).toMatchObject([{ distinctId: FABIA_USER_ID }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses a member the chat is only shared with for reading",
    Effect.fn(
      function* () {
        const { conversationId, messageId } = yield* seedLimitedReply(limitCard());

        yield* shareWithFabia(conversationId, "read");

        const refused = yield* runMutator(aiLimitResumeServerMutators.resumeWhenAvailable, {
          args: { conversationId, assistantMessageId: messageId },
          ctx: FABIA_CTX,
        }).pipe(Effect.flip);

        expect(refused).toMatchObject({
          _tag: "NotAllowedException",
          message: "You don't have access to this conversation.",
        });
        expect(yield* resumeJobs).toStrictEqual([]);
        expect(yield* errorSegmentPart(messageId)).not.toMatchObject({
          data: { nextAttemptAt: expect.anything() },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses a limit card that has no failed stream or reset time",
    Effect.fn(
      function* () {
        const noStream = yield* seedLimitedReply(limitCardWithout("failedStreamId"));
        const noReset = yield* seedLimitedReply(limitCardWithout("resetsAt"));

        const refusals = yield* Effect.forEach([noStream, noReset], (reply) =>
          runMutator(aiLimitResumeServerMutators.resumeWhenAvailable, {
            args: { conversationId: reply.conversationId, assistantMessageId: reply.messageId },
            ctx: BRUNO_CTX,
          }).pipe(Effect.flip),
        );

        expect(refusals).toMatchObject([
          { _tag: "NotAllowedException", message: "This reply isn't waiting on a usage limit." },
          { _tag: "NotAllowedException", message: "This reply isn't waiting on a usage limit." },
        ]);
        expect(yield* resumeJobs).toStrictEqual([]);
        expect(yield* errorSegmentPart(noStream.messageId)).not.toMatchObject({
          data: { nextAttemptAt: expect.anything() },
        });
        expect(yield* errorSegmentPart(noReset.messageId)).not.toMatchObject({
          data: { nextAttemptAt: expect.anything() },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});
