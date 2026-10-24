import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import {
  activityScopeKey,
  CIRCLE_AGENT_ACTOR_ID,
  orgActivityChannel,
  typingRedisKey,
} from "@reintersect/effect/schema";
import { agentTypingMember } from "@reintersect/effect/services/agentTyping";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { observeRedisPublications, runRedisCommand } from "@reintersect/effect/test/redis";
import {
  documentNode,
  paragraphNode,
  reintersectMentionNode,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { scheduleChatAgentTurn } from "#circleChat/agentMention";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { commentServerMutators } from "#mutations/server/comment";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

const MENTION_CONTENT = documentNode([
  paragraphNode([reintersectMentionNode(), textNode(" can you check the deploy?")]),
]);

const FOLLOW_UP_CONTENT = documentNode([textParagraphNode("Which step failed?")]);

const QUESTION_CONTENT = documentNode([textParagraphNode("How long is the digest window now?")]);

interface SendOptions {
  readonly content: JSONContent;
  readonly postId?: string;
  readonly replyToMessageId?: string;
}

const send = Effect.fn("test.send")(function* ({ content, postId, replyToMessageId }: SendOptions) {
  const createdAt = Date.now();
  const id = createId();

  yield* runMutator(circleChatServerMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content,
      postId,
      postSubscriberId: postId === undefined ? undefined : createId(),
      replyToMessageId,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const edit = Effect.fn("test.edit")(function* (id: string, content: JSONContent) {
  yield* runMutator(commentServerMutators.edit, { args: { id, content }, ctx: BRUNO_CTX });
});

const startConversation = Effect.fn("test.startConversation")(function* () {
  const messageId = yield* send({ content: validParagraphContent });
  const postId = createId();

  yield* runMutator(circleChatServerMutators.startConversation, {
    args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const seedAgentAnswer = Effect.fn("test.seedAgentAnswer")(function* (postId: string) {
  const db = yield* PrismaService;

  const id = createId();
  const createdAt = new Date();

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      teamId: ALL_HANDS_TEAM_ID,
      postId,
      filing: "explicit",
      authorId: CIRCLE_AGENT_ACTOR_ID,
      triggeredByMemberId: BRUNO_MEMBER_ID,
      content: documentNode([textParagraphNode("The deploy failed on the migration step.")]),
      createdAt,
      updatedAt: createdAt,
    },
  });

  return id;
});

const jobsNamed = Effect.fn("test.jobsNamed")(function* (jobId: string) {
  const bgJobs = yield* BackgroundJobsTest;

  const jobs = yield* bgJobs.getScheduledJobs;

  return jobs.filter((job) => job.jobId === jobId);
});

const connectToSlack = Effect.fn("test.connectToSlack")(function* (
  peerStatus: ConnectPeerStatus = "active",
) {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      secret: { create: { linkNonce: createId() } },
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: ALL_HANDS_TEAM_ID,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
          },
          {
            kind: "slack",
            role: "peer",
            status: peerStatus,
            displayName: "Rocicorp",
            chatChannelId: `C${createId()}`,
          },
        ],
      },
    },
  });
});

interface InternalAskOptions {
  readonly postId: string | null;
  readonly content?: JSONContent;
  readonly replyToMessageId?: string;
}

const askFromInternalMessage = Effect.fn("test.askFromInternalMessage")(function* ({
  postId,
  content = MENTION_CONTENT,
  replyToMessageId,
}: InternalAskOptions) {
  const db = yield* PrismaService;

  const messageId = createId();
  const createdAt = Date.now();

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: messageId,
      teamId: ALL_HANDS_TEAM_ID,
      postId,
      filing: postId === null ? "pending" : "explicit",
      internal: true,
      authorId: BRUNO_MEMBER_ID,
      replyToMessageId,
      content,
      createdAt: new Date(createdAt),
      updatedAt: new Date(createdAt),
    },
  });
  yield* runInServerTransaction(
    scheduleChatAgentTurn({
      ctx: BRUNO_CTX,
      teamId: ALL_HANDS_TEAM_ID,
      messageId,
      postId,
      replyToMessageId: replyToMessageId ?? null,
      content,
      createdAt,
    }),
  );

  return messageId;
});

const withServer = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.provide(createServerTestLayer({ seed: true })),
    Effect.withConfigProvider(MockConfigProvider),
  );

describe("chat mentions of Reintersect", () => {
  it.effect("immediately schedules filing an unfiled mention through the agent mention job", () =>
    withServer(
      Effect.gen(function* () {
        const messageId = yield* send({ content: MENTION_CONTENT });

        expect(yield* jobsNamed("circle-chat-agent-mention")).toEqual([
          expect.objectContaining({
            idempotencyKey: messageId,
            payload: {
              teamId: ALL_HANDS_TEAM_ID,
              messageId,
              triggeredByMemberId: BRUNO_MEMBER_ID,
              reason: "mention",
            },
            options: expect.objectContaining({ attempts: 8 }),
          }),
        ]);
        expect((yield* jobsNamed("circle-chat-agent-mention"))[0]?.options.delay).toBeUndefined();
        expect(yield* jobsNamed("circle-agent-turn")).toEqual([]);
      }),
    ),
  );

  it.effect("leaves an unfiled message without a mention alone", () =>
    withServer(
      Effect.gen(function* () {
        yield* send({ content: validParagraphContent });

        expect(yield* jobsNamed("circle-chat-agent-mention")).toEqual([]);
        expect(yield* jobsNamed("circle-agent-turn")).toEqual([]);
      }),
    ),
  );

  it.effect("runs the existing circle agent turn for a mention in a filed message", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const messageId = yield* send({ content: MENTION_CONTENT, postId });

        expect(yield* jobsNamed("circle-agent-turn")).toEqual([
          expect.objectContaining({
            idempotencyKey: `circle-agent-reply-${messageId}`,
            payload: {
              postId,
              sourceReplyId: messageId,
              triggeredByMemberId: BRUNO_MEMBER_ID,
              mode: "explicit",
              repliesToId: messageId,
            },
          }),
        ]);
        expect(yield* jobsNamed("circle-chat-agent-mention")).toEqual([]);
      }),
    ),
  );
});

describe("inline replies to Reintersect in chat", () => {
  it.effect("files an unfiled inline reply to its answer without a mention", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const answerId = yield* seedAgentAnswer(postId);
        const messageId = yield* send({
          content: FOLLOW_UP_CONTENT,
          replyToMessageId: answerId,
        });

        expect(yield* jobsNamed("circle-chat-agent-mention")).toEqual([
          expect.objectContaining({
            idempotencyKey: messageId,
            payload: {
              teamId: ALL_HANDS_TEAM_ID,
              messageId,
              triggeredByMemberId: BRUNO_MEMBER_ID,
              reason: "inlineReply",
            },
          }),
        ]);
        expect(yield* jobsNamed("circle-agent-turn")).toEqual([]);
      }),
    ),
  );

  it.effect("runs an explicit turn for a filed inline reply to its answer", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const answerId = yield* seedAgentAnswer(postId);
        const messageId = yield* send({
          content: FOLLOW_UP_CONTENT,
          postId,
          replyToMessageId: answerId,
        });

        expect(yield* jobsNamed("circle-agent-turn")).toEqual([
          expect.objectContaining({
            idempotencyKey: `circle-agent-reply-${messageId}`,
            payload: {
              postId,
              sourceReplyId: messageId,
              triggeredByMemberId: BRUNO_MEMBER_ID,
              mode: "explicit",
              repliesToId: messageId,
            },
          }),
        ]);
        expect(yield* jobsNamed("circle-chat-agent-mention")).toEqual([]);
      }),
    ),
  );

  it.effect("leaves an inline reply to a person alone, filed or not", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const unfiledParent = yield* send({ content: validParagraphContent });
        const filedParent = yield* send({ content: validParagraphContent, postId });

        yield* send({ content: FOLLOW_UP_CONTENT, replyToMessageId: unfiledParent });
        yield* send({ content: FOLLOW_UP_CONTENT, postId, replyToMessageId: filedParent });

        expect(yield* jobsNamed("circle-chat-agent-mention")).toEqual([]);
        expect(yield* jobsNamed("circle-agent-turn")).toEqual([]);
      }),
    ),
  );

  it.effect("wakes it as a mention when an inline reply to a person mentions it", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const unfiledParent = yield* send({ content: validParagraphContent });
        const filedParent = yield* send({ content: validParagraphContent, postId });
        const unfiledId = yield* send({
          content: MENTION_CONTENT,
          replyToMessageId: unfiledParent,
        });
        const filedId = yield* send({
          content: MENTION_CONTENT,
          postId,
          replyToMessageId: filedParent,
        });

        expect(yield* jobsNamed("circle-chat-agent-mention")).toMatchObject([
          { idempotencyKey: unfiledId, payload: { messageId: unfiledId, reason: "mention" } },
        ]);
        expect(yield* jobsNamed("circle-agent-turn")).toMatchObject([
          { payload: { sourceReplyId: filedId, mode: "explicit", repliesToId: filedId } },
        ]);
      }),
    ),
  );

  it.effect("wakes it once for an unfiled inline reply that also mentions it", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const answerId = yield* seedAgentAnswer(postId);
        const messageId = yield* send({ content: MENTION_CONTENT, replyToMessageId: answerId });

        expect(yield* jobsNamed("circle-chat-agent-mention")).toMatchObject([
          { idempotencyKey: messageId, payload: { messageId, reason: "inlineReply" } },
        ]);
        expect(yield* jobsNamed("circle-agent-turn")).toEqual([]);
      }),
    ),
  );

  it.effect("runs one turn for a filed inline reply that also mentions it", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const answerId = yield* seedAgentAnswer(postId);
        const messageId = yield* send({
          content: MENTION_CONTENT,
          postId,
          replyToMessageId: answerId,
        });

        expect(yield* jobsNamed("circle-agent-turn")).toMatchObject([
          { payload: { sourceReplyId: messageId, mode: "explicit", repliesToId: messageId } },
        ]);
        expect(yield* jobsNamed("circle-chat-agent-mention")).toEqual([]);
      }),
    ),
  );
});

const MENTION_AGAIN = documentNode([
  paragraphNode([reintersectMentionNode(), textNode(" can you check the deploy again?")]),
]);

const keysOf = (jobs: ReadonlyArray<{ readonly idempotencyKey?: string | undefined }>) =>
  new Set(jobs.map(({ idempotencyKey }) => idempotencyKey));

describe("edits that add a mention of Reintersect", () => {
  it.effect("wake it like a new message, filed or not, instead of hinting", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const unfiledId = yield* send({ content: validParagraphContent });
        const filedId = yield* send({ content: validParagraphContent, postId });

        yield* edit(unfiledId, MENTION_CONTENT);
        yield* edit(filedId, MENTION_CONTENT);

        expect(yield* jobsNamed("circle-chat-agent-mention")).toEqual([
          expect.objectContaining({
            idempotencyKey: unfiledId,
            payload: {
              teamId: ALL_HANDS_TEAM_ID,
              messageId: unfiledId,
              triggeredByMemberId: BRUNO_MEMBER_ID,
              reason: "mention",
            },
          }),
        ]);
        expect(yield* jobsNamed("circle-agent-turn")).toEqual([
          expect.objectContaining({
            idempotencyKey: `circle-agent-reply-${filedId}`,
            payload: {
              postId,
              sourceReplyId: filedId,
              triggeredByMemberId: BRUNO_MEMBER_ID,
              mode: "explicit",
              repliesToId: filedId,
            },
          }),
        ]);
        expect(yield* jobsNamed("answer-reply-question")).toEqual([]);
      }),
    ),
  );

  it.effect("start nothing new when the message already mentioned it, and keep the hint", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const unfiledId = yield* send({ content: MENTION_CONTENT });
        const filedId = yield* send({ content: MENTION_CONTENT, postId });

        yield* edit(unfiledId, MENTION_AGAIN);
        yield* edit(filedId, MENTION_AGAIN);

        expect(yield* jobsNamed("circle-chat-agent-mention")).toHaveLength(1);
        expect(yield* jobsNamed("circle-agent-turn")).toHaveLength(1);
        expect(yield* jobsNamed("answer-reply-question")).toMatchObject([
          { payload: { replyId: unfiledId } },
          { payload: { replyId: filedId } },
        ]);
      }),
    ),
  );

  it.effect("reuse the message's own keys when a removed mention comes back", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const unfiledId = yield* send({ content: MENTION_CONTENT });
        const filedId = yield* send({ content: MENTION_CONTENT, postId });

        yield* edit(unfiledId, QUESTION_CONTENT);
        yield* edit(filedId, QUESTION_CONTENT);
        yield* edit(unfiledId, MENTION_AGAIN);
        yield* edit(filedId, MENTION_AGAIN);

        expect(keysOf(yield* jobsNamed("circle-chat-agent-mention"))).toEqual(new Set([unfiledId]));
        expect(keysOf(yield* jobsNamed("circle-agent-turn"))).toEqual(
          new Set([`circle-agent-reply-${filedId}`]),
        );
      }),
    ),
  );

  it.effect("reuse the turn key of an inline reply to its answer that gains a mention", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const answerId = yield* seedAgentAnswer(postId);
        const messageId = yield* send({
          content: FOLLOW_UP_CONTENT,
          postId,
          replyToMessageId: answerId,
        });

        yield* edit(messageId, MENTION_CONTENT);

        expect(keysOf(yield* jobsNamed("circle-agent-turn"))).toEqual(
          new Set([`circle-agent-reply-${messageId}`]),
        );
      }),
    ),
  );
});

describe("chat mentions of Reintersect in a circle connected to Slack", () => {
  it.effect("never files an unfiled mention that crosses to the channel", () =>
    withServer(
      Effect.gen(function* () {
        yield* connectToSlack();
        yield* send({ content: MENTION_CONTENT });

        expect(yield* jobsNamed("circle-chat-agent-mention")).toEqual([]);
        expect(yield* jobsNamed("circle-agent-turn")).toEqual([]);
      }),
    ),
  );

  it.effect("never runs from a pane mention that crosses to the channel", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();

        yield* connectToSlack();
        yield* send({ content: MENTION_CONTENT, postId });

        expect(yield* jobsNamed("circle-agent-turn")).toEqual([]);
        expect(yield* jobsNamed("circle-chat-agent-mention")).toEqual([]);
      }),
    ),
  );

  it.effect("files an unfiled internal mention, as the board does for internal replies", () =>
    withServer(
      Effect.gen(function* () {
        yield* connectToSlack();

        const messageId = yield* askFromInternalMessage({ postId: null });

        expect(yield* jobsNamed("circle-chat-agent-mention")).toMatchObject([
          { idempotencyKey: messageId, payload: { teamId: ALL_HANDS_TEAM_ID, messageId } },
        ]);
      }),
    ),
  );

  it.effect("runs from an internal pane mention, as the board does for internal replies", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();

        yield* connectToSlack();

        const messageId = yield* askFromInternalMessage({ postId });

        expect(yield* jobsNamed("circle-agent-turn")).toMatchObject([
          { payload: { postId, sourceReplyId: messageId, mode: "explicit" } },
        ]);
      }),
    ),
  );

  it.effect("never wakes it from an inline reply to its answer that crosses to the channel", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const answerId = yield* seedAgentAnswer(postId);

        yield* connectToSlack();
        yield* send({ content: FOLLOW_UP_CONTENT, replyToMessageId: answerId });
        yield* send({ content: FOLLOW_UP_CONTENT, postId, replyToMessageId: answerId });

        expect(yield* jobsNamed("circle-chat-agent-mention")).toEqual([]);
        expect(yield* jobsNamed("circle-agent-turn")).toEqual([]);
      }),
    ),
  );

  it.effect("wakes it from an internal inline reply to its answer, filed or not", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const answerId = yield* seedAgentAnswer(postId);

        yield* connectToSlack();

        const unfiledId = yield* askFromInternalMessage({
          postId: null,
          content: FOLLOW_UP_CONTENT,
          replyToMessageId: answerId,
        });
        const filedId = yield* askFromInternalMessage({
          postId,
          content: FOLLOW_UP_CONTENT,
          replyToMessageId: answerId,
        });

        expect(yield* jobsNamed("circle-chat-agent-mention")).toMatchObject([
          { idempotencyKey: unfiledId, payload: { messageId: unfiledId, reason: "inlineReply" } },
        ]);
        expect(yield* jobsNamed("circle-agent-turn")).toMatchObject([
          { payload: { postId, sourceReplyId: filedId, mode: "explicit" } },
        ]);
      }),
    ),
  );

  it.effect("files an unfiled mention again once the connection ended", () =>
    withServer(
      Effect.gen(function* () {
        yield* connectToSlack("disconnected");

        const messageId = yield* send({ content: MENTION_CONTENT });

        expect(yield* jobsNamed("circle-chat-agent-mention")).toMatchObject([
          { idempotencyKey: messageId },
        ]);
      }),
    ),
  );
});

const CIRCLE_TYPING = { kind: "circle", teamId: ALL_HANDS_TEAM_ID } as const;

const circleTypers = runRedisCommand((redis) =>
  redis.zrange(typingRedisKey(CIRCLE_TYPING, CIRCLE_AGENT_ACTOR_ID), 0, -1),
);

const unavailableRedis = () => {
  const pipeline = {
    zadd: () => pipeline,
    expire: () => pipeline,
    zrem: () => pipeline,
    publish: () => pipeline,
    exec: () => Promise.reject(new Error("Redis unavailable")),
  };

  return { getConnection: { multi: () => pipeline } } as unknown as RedisClientService;
};

describe("Reintersect typing while a chat mention waits for its turn", () => {
  it.effect("shows on the circle chat as soon as an unfiled mention is accepted", () =>
    withServer(
      Effect.gen(function* () {
        const sent = yield* observeRedisPublications({
          operation: send({ content: MENTION_CONTENT }),
        });

        expect(yield* circleTypers).toEqual([agentTypingMember(sent.result)]);
        expect(sent.publications).toContainEqual({
          channel: orgActivityChannel(BRUNO_CTX.orgId),
          message: JSON.stringify({
            scopeKey: activityScopeKey(CIRCLE_TYPING, CIRCLE_AGENT_ACTOR_ID),
          }),
        });
      }),
    ),
  );

  it.effect("shows for an unfiled inline reply to its answer", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const answerId = yield* seedAgentAnswer(postId);
        const messageId = yield* send({ content: FOLLOW_UP_CONTENT, replyToMessageId: answerId });

        expect(yield* circleTypers).toEqual([agentTypingMember(messageId)]);
      }),
    ),
  );

  it.effect("shows for a filed mention once its turn is scheduled", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const messageId = yield* send({ content: MENTION_CONTENT, postId });

        expect(yield* jobsNamed("circle-agent-turn")).toMatchObject([
          { payload: { sourceReplyId: messageId } },
        ]);
        expect(yield* circleTypers).toEqual([agentTypingMember(messageId)]);
      }),
    ),
  );

  it.effect("doesn't show for a question it only hints on, filed or not", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();

        yield* send({ content: QUESTION_CONTENT });
        yield* send({ content: QUESTION_CONTENT, postId });

        expect(yield* jobsNamed("answer-reply-question")).toHaveLength(2);
        expect(yield* circleTypers).toEqual([]);
      }),
    ),
  );

  it.effect("doesn't show for a mention that crosses to a connected channel", () =>
    withServer(
      Effect.gen(function* () {
        yield* connectToSlack();
        yield* send({ content: MENTION_CONTENT });

        expect(yield* circleTypers).toEqual([]);
      }),
    ),
  );

  it.effect("still wakes Reintersect, filed or not, when the typing write fails", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();

        const unfiledId = yield* askFromInternalMessage({ postId: null }).pipe(
          Effect.provideService(RedisClientService, unavailableRedis()),
        );
        const filedId = yield* askFromInternalMessage({ postId }).pipe(
          Effect.provideService(RedisClientService, unavailableRedis()),
        );

        expect(yield* jobsNamed("circle-chat-agent-mention")).toMatchObject([
          { idempotencyKey: unfiledId },
        ]);
        expect(yield* jobsNamed("circle-agent-turn")).toMatchObject([
          { payload: { sourceReplyId: filedId } },
        ]);
        expect(yield* circleTypers).toEqual([]);
      }),
    ),
  );
});

const hintKeyFor = (messageId: string) => expect.stringMatching(`^reply-hint-${messageId}-\\d+$`);

describe("quiet hints for chat questions", () => {
  it.effect("schedules a hint for an unfiled question nobody addressed to Reintersect", () =>
    withServer(
      Effect.gen(function* () {
        const messageId = yield* send({ content: QUESTION_CONTENT });

        expect(yield* jobsNamed("answer-reply-question")).toEqual([
          expect.objectContaining({
            payload: { replyId: messageId },
            idempotencyKey: hintKeyFor(messageId),
          }),
        ]);
        expect(yield* jobsNamed("circle-chat-agent-mention")).toEqual([]);
      }),
    ),
  );

  it.effect("schedules a hint for a filed question nobody addressed to Reintersect", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const messageId = yield* send({ content: QUESTION_CONTENT, postId });

        expect(yield* jobsNamed("answer-reply-question")).toEqual([
          expect.objectContaining({
            payload: { replyId: messageId },
            idempotencyKey: hintKeyFor(messageId),
          }),
        ]);
        expect(yield* jobsNamed("circle-agent-turn")).toEqual([]);
      }),
    ),
  );

  it.effect("schedules no hint for a statement, filed or not", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();

        yield* send({ content: validParagraphContent });
        yield* send({ content: validParagraphContent, postId });

        expect(yield* jobsNamed("answer-reply-question")).toEqual([]);
      }),
    ),
  );

  it.effect("wakes Reintersect instead of hinting when a question mentions it", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const unfiledId = yield* send({ content: MENTION_CONTENT });
        const filedId = yield* send({ content: MENTION_CONTENT, postId });

        expect(yield* jobsNamed("circle-chat-agent-mention")).toMatchObject([
          { idempotencyKey: unfiledId, payload: { reason: "mention" } },
        ]);
        expect(yield* jobsNamed("circle-agent-turn")).toMatchObject([
          { payload: { sourceReplyId: filedId } },
        ]);
        expect(yield* jobsNamed("answer-reply-question")).toEqual([]);
      }),
    ),
  );

  it.effect("wakes Reintersect instead of hinting for an inline reply to its answer", () =>
    withServer(
      Effect.gen(function* () {
        const postId = yield* startConversation();
        const answerId = yield* seedAgentAnswer(postId);
        const unfiledId = yield* send({ content: FOLLOW_UP_CONTENT, replyToMessageId: answerId });
        const filedId = yield* send({
          content: FOLLOW_UP_CONTENT,
          postId,
          replyToMessageId: answerId,
        });

        expect(yield* jobsNamed("circle-chat-agent-mention")).toMatchObject([
          { idempotencyKey: unfiledId, payload: { reason: "inlineReply" } },
        ]);
        expect(yield* jobsNamed("circle-agent-turn")).toMatchObject([
          { payload: { sourceReplyId: filedId } },
        ]);
        expect(yield* jobsNamed("answer-reply-question")).toEqual([]);
      }),
    ),
  );

  it.effect("hints an inline reply to a person when it asks a question", () =>
    withServer(
      Effect.gen(function* () {
        const parentId = yield* send({ content: validParagraphContent });
        const messageId = yield* send({ content: QUESTION_CONTENT, replyToMessageId: parentId });

        expect(yield* jobsNamed("answer-reply-question")).toMatchObject([
          { payload: { replyId: messageId } },
        ]);
      }),
    ),
  );
});
