import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import {
  activityScopeKey,
  CIRCLE_AGENT_ACTOR_ID,
  typingRedisKey,
} from "@reintersect/effect/schema";
import { agentTypingMember } from "@reintersect/effect/services/agentTyping";
import { RedisClientService } from "@reintersect/effect/services/redis";
import {
  observeRedisPublications,
  PosthogTest,
  RedisTestLayer,
  runRedisCommand,
} from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "@reintersect/zero/test";
import { Cause, Duration, Effect, Exit, Fiber, Layer, Option, Ref, Schedule } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { StructuringSchedulingLive } from "#circleChat/jobs/scheduler";
import { MentionPlacementWait } from "#circleChat/mention/file";
import { type AgentMentionPayload, runAgentMention } from "#circleChat/mention/run";
import { applyPlacements, machinePostId } from "#circleChat/place/apply";
import { structuringLockId } from "#circleChat/place/circle";
import { CircleChatScheduling } from "#circleChat/scheduling";
import { CircleChatSchedulingLive } from "#circleChat/schedulingLive";
import { AddJobError } from "#exports/errors/index";
import { CircleChatAgentMention } from "#jobs/circleChatAgentMention";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { NotificationsTestLayer } from "#testFixtures/notifications";

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.mergeAll(CircleChatSchedulingLive, StructuringSchedulingLive).pipe(
    Layer.provideMerge(Layer.merge(BackgroundJobsTestLayer, RedisTestLayer)),
  ),
  NotificationsTestLayer,
  Layer.succeed(MentionPlacementWait, Duration.zero),
);

const withFlagOn = Effect.locally(MemoryFeatureGateOverride, true);

interface SendOptions {
  readonly text: string;
  readonly postId?: string;
  readonly replyToMessageId?: string;
}

const send = Effect.fn("test.send")(function* ({ text, postId, replyToMessageId }: SendOptions) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(text),
      postId,
      postSubscriberId: postId === undefined ? undefined : createId(),
      replyToMessageId,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const fileInto = Effect.fn("test.fileInto")(function* (messageId: string) {
  const postId = createId();

  yield* ensureAgentActor;
  yield* runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      requestKey: createId(),
      newConversations: [{ key: "N1", postId, titleText: "Deploy" }],
      placements: [{ messageId, conversation: "new:N1" }],
      cardUpdates: [],
      phaseChanges: [],
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const mention = (messageId: string, reason: AgentMentionPayload["reason"] = "mention") =>
  runAgentMention({
    teamId: ALL_HANDS_TEAM_ID,
    messageId,
    triggeredByMemberId: BRUNO_CTX.memberId,
    reason,
  });

const agentMessageIn = Effect.fn("test.agentMessageIn")(function* (postId: string) {
  const db = yield* PrismaService;

  const id = createId();
  const createdAt = new Date();

  yield* ensureAgentActor;
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      teamId: ALL_HANDS_TEAM_ID,
      postId,
      filing: "explicit",
      authorId: CIRCLE_AGENT_ACTOR_ID,
      triggeredByMemberId: BRUNO_CTX.memberId,
      content: textDocument("The deploy failed on the migration step."),
      createdAt,
      updatedAt: createdAt,
    },
  });

  return id;
});

const mentionLog = Effect.fn("test.mentionLog")(function* (messageId: string) {
  const db = yield* PrismaService;

  return yield* db.messagePlacementLog.findMany({
    where: { messageId, pass: "mention" },
    select: { role: true, pipeline: true, rule: true, chosen: true, outcome: true },
  });
});

const scheduledTurns = Effect.gen(function* () {
  const scheduled = yield* BackgroundJobsTest;

  const jobs = yield* scheduled.getScheduledJobs;

  return jobs.filter(({ jobId }) => jobId === "circle-agent-turn");
});

describe("runAgentMention", () => {
  it.effect.each(["new:stale", "smalltalk"])(
    "rejects an in-flight model's stale %s placement after filing the mention",
    (conversation) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const messageId = yield* send({ text: "@Reintersect check the deploy" });

        yield* mention(messageId);

        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: messageId },
          select: { postId: true, filing: true },
        });
        const requestKey = createId();
        const applied = yield* applyPlacements({
          teamId: ALL_HANDS_TEAM_ID,
          requestKey,
          moves: [{ messageId, conversation, expected: { postId: null, filing: "pending" } }],
          titleHints: new Map(),
          ctx: BRUNO_CTX,
        });

        expect(message).toEqual({ postId: expect.any(String), filing: "machine" });
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: messageId },
            select: { postId: true, filing: true },
          }),
        ).toEqual(message);
        expect(applied.createdPostIds).toEqual([]);
        expect(applied.messages).toMatchObject([{ messageId, outcome: "stale" }]);
        expect(
          yield* db.teamMessageBoardPost.findUnique({
            where: { id: machinePostId(requestKey, "stale") },
          }),
        ).toBeNull();
        expect(yield* scheduledTurns).toMatchObject([
          { payload: { postId: message.postId, sourceReplyId: messageId, mode: "explicit" } },
        ]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "files an unfiled mention into a new conversation, then hands the turn to the circle agent",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const messageId = yield* send({ text: "@Reintersect can you check the deploy?" });

        yield* mention(messageId);

        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: messageId },
          select: { postId: true, filing: true },
        });
        const postId = message.postId ?? "";
        const captured = yield* posthog.getCapturedEvents;
        const jobs = yield* (yield* BackgroundJobsTest).getScheduledJobs;

        expect(message.filing).toBe("machine");
        expect(yield* mentionLog(messageId)).toEqual([
          {
            role: "primary",
            pipeline: "mention",
            rule: "mention:new",
            chosen: postId,
            outcome: "applied",
          },
        ]);
        expect(jobs.map(({ jobId }) => jobId)).toContain("sync-comment-to-meilisearch");
        expect(yield* db.conversationCard.count({ where: { id: postId } })).toBe(1);
        expect(yield* scheduledTurns).toEqual([
          expect.objectContaining({
            idempotencyKey: `circle-agent-reply-${messageId}`,
            payload: {
              postId,
              sourceReplyId: messageId,
              triggeredByMemberId: BRUNO_CTX.memberId,
              mode: "explicit",
              repliesToId: null,
            },
          }),
        ]);
        expect(
          captured.filter(({ event }) => event === "circle_chat_conversation_started"),
        ).toMatchObject([
          {
            properties: expect.objectContaining({
              conversation_id: postId,
              pass: "agent_mention",
            }),
          },
        ]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "waits for the placement pass and files the mention where it placed it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const parent = yield* send({ text: "deploy is red again" });
        const postId = yield* fileInto(parent);
        const postCount = yield* db.teamMessageBoardPost.count({
          where: { teamId: ALL_HANDS_TEAM_ID },
        });
        const messageId = yield* send({ text: "@Reintersect is it the migration again?" });

        const filing = yield* Effect.fork(mention(messageId));

        yield* applyPlacements({
          teamId: ALL_HANDS_TEAM_ID,
          requestKey: createId(),
          moves: [
            { messageId, conversation: postId, expected: { postId: null, filing: "pending" } },
          ],
          titleHints: new Map(),
          ctx: BRUNO_CTX,
        });
        yield* Fiber.join(filing);

        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: messageId },
            select: { postId: true, filing: true },
          }),
        ).toEqual({ postId, filing: "machine" });
        expect(yield* mentionLog(messageId)).toEqual([]);
        expect(yield* db.teamMessageBoardPost.count({ where: { teamId: ALL_HANDS_TEAM_ID } })).toBe(
          postCount,
        );
        expect(yield* scheduledTurns).toMatchObject([
          { payload: { postId, sourceReplyId: messageId, mode: "explicit" } },
        ]);
      }).pipe(
        withFlagOn,
        Effect.provideService(MentionPlacementWait, Duration.seconds(10)),
        Effect.provide(testLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps an inline reply in its parent's conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const parent = yield* send({ text: "deploy is red again" });
        const postId = yield* fileInto(parent);
        const messageId = yield* send({
          text: "@Reintersect what broke?",
          replyToMessageId: parent,
        });

        yield* mention(messageId);

        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: messageId },
            select: { postId: true },
          }),
        ).toEqual({ postId });
        expect(yield* mentionLog(messageId)).toMatchObject([
          { rule: "mention:inlineReply", chosen: postId, outcome: "applied" },
        ]);
        expect(yield* scheduledTurns).toMatchObject([{ payload: { postId } }]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "files an inline reply to Reintersect beside its answer without a mention",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const parent = yield* send({ text: "deploy is red again" });
        const postId = yield* fileInto(parent);
        const answer = yield* agentMessageIn(postId);
        const messageId = yield* send({ text: "which migration?", replyToMessageId: answer });

        yield* mention(messageId, "inlineReply");

        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: messageId },
            select: { postId: true },
          }),
        ).toEqual({ postId });
        expect(yield* mentionLog(messageId)).toMatchObject([
          { rule: "mention:inlineReply", chosen: postId, outcome: "applied" },
        ]);
        expect(yield* scheduledTurns).toMatchObject([
          { payload: { postId, sourceReplyId: messageId, mode: "explicit" } },
        ]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a message that's already filed where it is",
    () =>
      Effect.gen(function* () {
        const parent = yield* send({ text: "pricing copy" });
        const postId = yield* fileInto(parent);
        const messageId = yield* send({ text: "@Reintersect draft it", postId });

        yield* mention(messageId);

        expect(yield* scheduledTurns).toMatchObject([{ payload: { postId } }]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "files and schedules an unfiled mention while a placement pass holds the circle",
    () =>
      Effect.gen(function* () {
        const redis = yield* RedisClientService;
        const db = yield* PrismaService;

        const messageId = yield* send({ text: "@Reintersect anyone?" });

        yield* redis.synchronizedMutex(structuringLockId(ALL_HANDS_TEAM_ID)).lock;

        yield* mention(messageId);

        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: messageId },
          select: { postId: true },
        });

        expect(message.postId).not.toBeNull();
        expect(yield* scheduledTurns).toMatchObject([
          { payload: { postId: message.postId, sourceReplyId: messageId, mode: "explicit" } },
        ]);
      }).pipe(Effect.scoped, withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules an already filed mention while a placement pass holds the circle",
    () =>
      Effect.gen(function* () {
        const redis = yield* RedisClientService;

        const parent = yield* send({ text: "pricing copy" });
        const postId = yield* fileInto(parent);
        const messageId = yield* send({ text: "@Reintersect draft it", postId });

        yield* redis.synchronizedMutex(structuringLockId(ALL_HANDS_TEAM_ID)).lock;
        yield* mention(messageId);

        expect(yield* scheduledTurns).toMatchObject([
          { payload: { postId, sourceReplyId: messageId, mode: "explicit" } },
        ]);
      }).pipe(Effect.scoped, withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

const CIRCLE_TYPING = { kind: "circle", teamId: ALL_HANDS_TEAM_ID } as const;

const CIRCLE_TYPING_INVALIDATION = JSON.stringify({
  scopeKey: activityScopeKey(CIRCLE_TYPING, CIRCLE_AGENT_ACTOR_ID),
});

const circleTypers = runRedisCommand((redis) =>
  redis.zrange(typingRedisKey(CIRCLE_TYPING, CIRCLE_AGENT_ACTOR_ID), 0, -1),
);

const circleTypingAnnouncements = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  observeRedisPublications({ operation }).pipe(
    Effect.map(
      ({ publications }) =>
        publications.filter(({ message }) => message === CIRCLE_TYPING_INVALIDATION).length,
    ),
  );

describe("runAgentMention typing", () => {
  it.effect(
    "holds Reintersect's typing on the circle chat while it files the mention",
    () =>
      Effect.gen(function* () {
        const zero = yield* ServerZero;
        const redis = yield* RedisClientService;

        const seen = yield* Ref.make<ReadonlyArray<ReadonlyArray<string>>>([]);
        const messageId = yield* send({ text: "@Reintersect can you check the deploy?" });
        const watchFiling: ServerZero["runMutator"] = (mutator, options) =>
          Effect.promise(() =>
            redis.getConnection.zrange(typingRedisKey(CIRCLE_TYPING, CIRCLE_AGENT_ACTOR_ID), 0, -1),
          ).pipe(
            Effect.flatMap((typers) => Ref.update(seen, (all) => [...all, typers])),
            Effect.andThen(zero.runMutator(mutator, options)),
          );

        yield* mention(messageId).pipe(
          Effect.provideService(ServerZero, ServerZero.make({ ...zero, runMutator: watchFiling })),
        );

        const snapshots = yield* Ref.get(seen);

        expect(snapshots.length).toBeGreaterThan(0);
        expect(snapshots).toEqual(snapshots.map(() => [agentTypingMember(messageId)]));
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "hands the typing to the turn it schedules instead of clearing it",
    () =>
      Effect.gen(function* () {
        const messageId = yield* send({ text: "@Reintersect can you check the deploy?" });

        const announcements = yield* circleTypingAnnouncements(mention(messageId));

        expect(yield* scheduledTurns).toMatchObject([{ payload: { sourceReplyId: messageId } }]);
        expect(yield* circleTypers).toEqual([agentTypingMember(messageId)]);
        expect(announcements).toBe(1);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "holds the typing while it waits for the placement pass, then hands it to the turn",
    () =>
      Effect.gen(function* () {
        const parent = yield* send({ text: "deploy is red again" });
        const postId = yield* fileInto(parent);
        const messageId = yield* send({ text: "@Reintersect is it the migration again?" });

        const filing = yield* Effect.fork(mention(messageId));

        yield* circleTypers.pipe(
          Effect.repeat({
            schedule: Schedule.spaced("50 millis"),
            until: (typers) => typers.length > 0,
          }),
          Effect.timeout("5 seconds"),
        );

        expect(yield* circleTypers).toEqual([agentTypingMember(messageId)]);
        expect(yield* scheduledTurns).toEqual([]);

        yield* applyPlacements({
          teamId: ALL_HANDS_TEAM_ID,
          requestKey: createId(),
          moves: [
            { messageId, conversation: postId, expected: { postId: null, filing: "pending" } },
          ],
          titleHints: new Map(),
          ctx: BRUNO_CTX,
        });
        yield* Fiber.join(filing);

        expect(yield* scheduledTurns).toMatchObject([
          { payload: { postId, sourceReplyId: messageId, mode: "explicit" } },
        ]);
        expect(yield* circleTypers).toEqual([agentTypingMember(messageId)]);
      }).pipe(
        withFlagOn,
        Effect.provideService(MentionPlacementWait, Duration.seconds(10)),
        Effect.provide(testLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect.each(["message gone", "member missing"] as const)(
    "clears the typing at once when no turn is scheduled (%s)",
    (reason) =>
      Effect.gen(function* () {
        const messageId =
          reason === "message gone" ? createId() : yield* send({ text: "@Reintersect anyone?" });

        const announcements = yield* circleTypingAnnouncements(
          runAgentMention({
            teamId: ALL_HANDS_TEAM_ID,
            messageId,
            triggeredByMemberId: reason === "member missing" ? createId() : BRUNO_CTX.memberId,
            reason: "mention",
          }),
        );

        expect(yield* scheduledTurns).toEqual([]);
        expect(yield* circleTypers).toEqual([]);
        expect(announcements).toBe(2);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the typing for the retry when the turn can't be scheduled, and clears it when the job gives up",
    () =>
      Effect.gen(function* () {
        const scheduling = yield* CircleChatScheduling;

        const messageId = yield* send({ text: "@Reintersect can you check the deploy?" });
        const refused = new AddJobError({
          jobId: "circle-agent-turn",
          originalError: Option.none(),
        });
        const payload: AgentMentionPayload = {
          teamId: ALL_HANDS_TEAM_ID,
          messageId,
          triggeredByMemberId: BRUNO_CTX.memberId,
          reason: "mention",
        };

        const exit = yield* runAgentMention(payload).pipe(
          Effect.provideService(CircleChatScheduling, {
            ...scheduling,
            agentTurn: () => Effect.fail(refused),
          }),
          Effect.exit,
        );

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* circleTypers).toEqual([agentTypingMember(messageId)]);

        yield* CircleChatAgentMention.onFinalFailure?.(payload, Cause.fail(refused)) ?? Effect.void;

        expect(yield* circleTypers).toEqual([]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
