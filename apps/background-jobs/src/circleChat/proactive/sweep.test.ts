import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "@reintersect/zero/test";
import { Effect, Layer, Option, Ref, TestClock } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import {
  CircleChatPeriodicSchedulingTest,
  CircleChatSchedulingRecorder,
} from "#circleChat/periodicScheduling";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { writeProactiveLog } from "./ledger.ts";
import { sweepProactiveCandidates } from "./sweep.ts";

const NOW = Date.parse("2026-10-10T12:00:00.000Z");

const HOUR = 60 * 60_000;

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  CircleChatPeriodicSchedulingTest,
);

const conversationAt = Effect.fn("test.conversationAt")(function* (hoursAgo: number) {
  const messageId = createId();
  const postId = createId();
  const createdAt = NOW - hoursAgo * HOUR;

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id: messageId,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument("who owns the SSO doc?"),
    },
    ctx: BRUNO_CTX,
  });
  yield* runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      requestKey: createId(),
      newConversations: [{ key: "N1", postId, titleText: "SSO doc" }],
      placements: [{ messageId, conversation: "new:N1" }],
      cardUpdates: [],
      phaseChanges: [],
    },
    ctx: BRUNO_CTX,
  });

  return { postId, messageId };
});

describe("sweepProactiveCandidates", () => {
  it.effect(
    "checks stuck loops, unanswered questions and conversations active right now",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* CircleChatSchedulingRecorder;

        yield* TestClock.setTime(NOW);
        yield* ensureAgentActor;

        const stuck = yield* conversationAt(72);
        const question = yield* conversationAt(3);
        const fresh = yield* conversationAt(1);
        const live = yield* conversationAt(0.1);
        const openQuestion = (messageId: string) => [
          { messageId, askedBy: BRUNO_MEMBER_ID, addressedTo: [] },
        ];

        yield* db.conversationCard.update({
          where: { id: stuck.postId },
          data: {
            phase: "agreed",
            phaseChangedAt: new Date(NOW - 30 * HOUR),
            lastMessageAt: new Date(NOW - 30 * HOUR),
            agreedAt: new Date(NOW - 72 * HOUR),
          },
        });
        yield* db.conversationCard.update({
          where: { id: question.postId },
          data: {
            lastMessageAt: new Date(NOW - 3 * HOUR),
            openQuestions: openQuestion(question.messageId),
          },
        });
        yield* db.conversationCard.update({
          where: { id: fresh.postId },
          data: {
            lastMessageAt: new Date(NOW - HOUR),
            openQuestions: openQuestion(fresh.messageId),
          },
        });

        const scheduled = yield* sweepProactiveCandidates(NOW);

        expect(scheduled).toBe(3);
        expect(yield* Ref.get(recorder)).toEqual(
          expect.arrayContaining([
            {
              job: "proactiveCheck",
              teamId: ALL_HANDS_TEAM_ID,
              requestKey: `stuck-${stuck.postId}-2026-10-10`,
              candidate: { _tag: "stuck", postId: stuck.postId },
            },
            {
              job: "proactiveCheck",
              teamId: ALL_HANDS_TEAM_ID,
              requestKey: `answerable-${question.postId}-${question.messageId}`,
              candidate: {
                _tag: "answerable",
                postId: question.postId,
                messageId: question.messageId,
              },
            },
            {
              job: "proactiveCheck",
              teamId: ALL_HANDS_TEAM_ID,
              requestKey: `same_topic-${live.postId}-2026-10-10`,
              candidate: { _tag: "same_topic", postId: live.postId },
            },
          ]),
        );
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules nothing in a circle connected to a Discord forum",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* CircleChatSchedulingRecorder;

        yield* TestClock.setTime(NOW);
        yield* ensureAgentActor;
        yield* conversationAt(0.1);

        const connection = yield* db.teamConnection.create({ data: {}, select: { id: true } });

        yield* db.teamConnectionPeer.createMany({
          data: [
            {
              connectionId: connection.id,
              kind: "reintersect",
              role: "host",
              status: "active",
              teamId: ALL_HANDS_TEAM_ID,
              displayName: "All Hands",
            },
            {
              connectionId: connection.id,
              kind: "discord",
              role: "peer",
              status: "active",
              chatChannelKind: "forum",
              displayName: "#launch-forum",
            },
          ],
        });

        expect(yield* sweepProactiveCandidates(NOW)).toBe(0);
        expect(yield* Ref.get(recorder)).toEqual([]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps speaking to its own people in a guest circle shared with another workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* CircleChatSchedulingRecorder;

        yield* TestClock.setTime(NOW);
        yield* ensureAgentActor;

        const live = yield* conversationAt(0.1);
        const connection = yield* db.teamConnection.create({ data: {}, select: { id: true } });

        yield* db.teamConnectionPeer.createMany({
          data: [
            {
              connectionId: connection.id,
              kind: "reintersect",
              role: "peer",
              status: "active",
              teamId: ALL_HANDS_TEAM_ID,
              displayName: "All Hands",
            },
            {
              connectionId: connection.id,
              kind: "reintersect",
              role: "host",
              status: "active",
              displayName: "Acme",
            },
          ],
        });

        expect(yield* sweepProactiveCandidates(NOW)).toBe(1);
        expect(yield* Ref.get(recorder)).toEqual([
          {
            job: "proactiveCheck",
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: `same_topic-${live.postId}-2026-10-10`,
            candidate: { _tag: "same_topic", postId: live.postId },
          },
        ]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "holds a candidate back while the circle is rate limited instead of spending its one check",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* CircleChatSchedulingRecorder;

        yield* TestClock.setTime(NOW);
        yield* ensureAgentActor;

        const stuck = yield* conversationAt(72);
        const spoken = yield* conversationAt(72);

        yield* db.conversationCard.update({
          where: { id: stuck.postId },
          data: {
            phase: "agreed",
            phaseChangedAt: new Date(NOW - 72 * HOUR),
            lastMessageAt: new Date(NOW - 48 * HOUR),
            agreedAt: new Date(NOW - 72 * HOUR),
          },
        });
        yield* writeProactiveLog({
          teamId: ALL_HANDS_TEAM_ID,
          postId: spoken.postId,
          cardRevision: 0,
          requestKey: "stuck-earlier",
          call: {
            provider: "rules",
            pipeline: "rules",
            model: Option.none(),
            promptVersion: "test",
            costUsd: Option.none(),
            latencyMs: Option.none(),
            fallbackReason: Option.none(),
          },
          input: {},
          output: { proactiveCase: "stuck", verdict: "would_speak", mode: "would_speak", keys: [] },
          outcome: "logged",
          atMs: NOW - 10 * 60_000,
        });

        expect(yield* sweepProactiveCandidates(NOW)).toBe(0);
        expect(yield* Ref.get(recorder)).toEqual([]);
        expect(yield* sweepProactiveCandidates(NOW + 2 * HOUR)).toBe(1);
        expect(yield* Ref.get(recorder)).toEqual([
          expect.objectContaining({ candidate: { _tag: "stuck", postId: stuck.postId } }),
        ]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a conversation of imported history alone until someone writes in it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* CircleChatSchedulingRecorder;

        yield* TestClock.setTime(NOW);
        yield* ensureAgentActor;

        const stuck = yield* conversationAt(72);
        const question = yield* conversationAt(3);
        const live = yield* conversationAt(0.1);
        const chatImport = yield* db.chatImport.create({
          data: { organizationId: REINTERSECT_ORG_ID, provider: "slack", source: "oauth" },
          select: { id: true },
        });

        yield* db.conversationCard.update({
          where: { id: stuck.postId },
          data: {
            phase: "agreed",
            phaseChangedAt: new Date(NOW - 30 * HOUR),
            lastMessageAt: new Date(NOW - 30 * HOUR),
            agreedAt: new Date(NOW - 72 * HOUR),
          },
        });
        yield* db.conversationCard.update({
          where: { id: question.postId },
          data: {
            lastMessageAt: new Date(NOW - 3 * HOUR),
            openQuestions: [
              { messageId: question.messageId, askedBy: BRUNO_MEMBER_ID, addressedTo: [] },
            ],
          },
        });
        yield* db.chatArchiveMessage.createMany({
          data: [stuck, question, live].map(({ messageId }, index) => ({
            id: createId(),
            organizationId: REINTERSECT_ORG_ID,
            importId: chatImport.id,
            provider: "slack" as const,
            teamId: ALL_HANDS_TEAM_ID,
            sourceChannelId: "C1",
            sourceChannelName: "general",
            sourceMessageId: `source-${index}`,
            kind: "message" as const,
            plainText: "who owns the SSO doc?",
            commentId: messageId,
            createdAt: new Date(NOW - HOUR),
          })),
        });

        expect(yield* sweepProactiveCandidates(NOW)).toBe(0);
        expect(yield* Ref.get(recorder)).toEqual([]);

        const replyId = createId();
        const repliedAt = NOW - 60_000;

        yield* runMutator(circleChatClientMutators.send, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            id: replyId,
            eventId: createUlid(repliedAt),
            createdAt: repliedAt,
            content: textDocument("I do, it lands on Friday"),
          },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(circleChatSystemMutators.applyStructuring, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: createId(),
            newConversations: [],
            placements: [{ messageId: replyId, conversation: live.postId }],
            cardUpdates: [],
            phaseChanges: [],
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* sweepProactiveCandidates(NOW)).toBe(1);
        expect(yield* Ref.get(recorder)).toEqual([
          expect.objectContaining({ candidate: { _tag: "same_topic", postId: live.postId } }),
        ]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
