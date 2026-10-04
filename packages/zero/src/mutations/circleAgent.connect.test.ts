import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Effect, Exit, Record } from "effect";
import { createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
import { circleAgentMutators } from "#mutations/index";

const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

interface ConnectAllHandsOptions {
  own: ConnectPeerStatus;
  host: ConnectPeerStatus;
}

const connectAllHandsAsPeer = Effect.fn("test.connectAllHandsAsPeer")(function* ({
  own,
  host,
}: ConnectAllHandsOptions) {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });

  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        connectionId: connection.id,
        kind: "reintersect",
        role: "host",
        status: host,
        teamId: host === "gone" ? null : FRENS_TEAM_ID,
        displayName: "Northwind",
      },
      {
        connectionId: connection.id,
        kind: "reintersect",
        role: "peer",
        status: own,
        teamId: ALL_HANDS_TEAM_ID,
        displayName: "Reintersect",
      },
    ],
  });
});

const seedPost = Effect.fn("test.seedPost")(function* () {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });

  const post = yield* db.teamMessageBoardPost.create({
    data: {
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: validParagraphContent,
      content: validParagraphContent,
    },
  });

  return post.id;
});

const seedReply = Effect.fn("test.seedReply")(function* (postId: string) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.create({
    data: { postId, authorId: FABIA_MEMBER_ID, content: validParagraphContent },
  });

  return reply.id;
});

const postAgentReply = (postId: string) => {
  const createdAt = Date.now();
  const id = createId();

  return runMutator(circleAgentMutators.postReply, {
    args: {
      id,
      postId,
      repliesToId: null,
      content: validParagraphContent,
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: fabia,
  }).pipe(
    Effect.exit,
    Effect.map((exit) => ({ exit, id })),
  );
};

interface AgentHandoffOptions {
  readonly postId: string;
  readonly replyId: string;
}

interface AgentHandoffIds {
  readonly postReaction: string;
  readonly replyReaction: string;
  readonly chat: string;
}

const agentHandoffWrites = ({ postId, replyId }: AgentHandoffOptions) => {
  const createdAt = Date.now();
  const ids: AgentHandoffIds = {
    postReaction: createId(),
    replyReaction: createId(),
    chat: createId(),
  };

  return Effect.all({
    postReaction: runMutator(circleAgentMutators.react, {
      args: { id: ids.postReaction, target: "post", targetId: postId, emoji: "🎉", createdAt },
      ctx: fabia,
    }).pipe(Effect.exit),
    replyReaction: runMutator(circleAgentMutators.react, {
      args: { id: ids.replyReaction, target: "reply", targetId: replyId, emoji: "🙏", createdAt },
      ctx: fabia,
    }).pipe(Effect.exit),
    chat: runMutator(circleAgentMutators.startChat, {
      args: {
        id: ids.chat,
        postId,
        threadRootId: replyId,
        circleId: ALL_HANDS_TEAM_ID,
        title: "Billing migration rollout",
        modelProvider: "AnthropicClaudeCode",
        modelId: "claude-opus-4-5",
        reasoningEffort: null,
        participantMemberIds: [BRUNO_MEMBER_ID],
        brief: "Bruno and Fabia are picking the freeze window.",
        request: {
          messageId: createId(),
          eventId: createUlid(createdAt - 1000),
          content: validParagraphContent,
        },
        attachmentIds: [],
        answer: {
          messageId: createId(),
          eventId: createUlid(createdAt),
          text: "Here is the plan.",
        },
        systemEventId: createId(),
        createdAt,
      },
      ctx: fabia,
    }).pipe(Effect.exit),
  }).pipe(Effect.map((exits) => ({ exits, ids })));
};

const handoffRowCounts = Effect.fn("test.handoffRowCounts")(function* (ids: AgentHandoffIds) {
  const db = yield* PrismaService;

  return {
    postReaction: yield* db.teamMessageBoardPostReaction.count({ where: { id: ids.postReaction } }),
    replyReaction: yield* db.teamMessageBoardPostCommentReaction.count({
      where: { id: ids.replyReaction },
    }),
    chat: yield* db.memberAgentConversation.count({ where: { id: ids.chat } }),
    chatShares: yield* db.sharedCircleToMemberAgentConversation.count({
      where: { conversationId: ids.chat },
    }),
  };
});

const replyExists = Effect.fn("test.replyExists")(function* (id: string) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.findUnique({ where: { id } });

  return reply !== null;
});

describe("[zero.client] circleAgent.postReply in connected circles", () => {
  it.effect.each([
    { own: "disconnected", host: "active" },
    { own: "revoked", host: "active" },
    { own: "active", host: "gone" },
    { own: "active", host: "disconnected" },
  ] as const)("refuses an agent reply in a read-only copy (own $own, host $host)", (peers) =>
    Effect.gen(function* () {
      const postId = yield* seedPost();

      yield* connectAllHandsAsPeer(peers);

      const { exit, id } = yield* postAgentReply(postId);

      expect(exit).toStrictEqual(Exit.fail(new ConnectCircleReadOnlyError()));
      expect(yield* replyExists(id)).toBe(false);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("writes an agent reply in a live peer copy", () =>
    Effect.gen(function* () {
      const postId = yield* seedPost();

      yield* connectAllHandsAsPeer({ own: "active", host: "active" });

      const { exit, id } = yield* postAgentReply(postId);

      expect(exit).toStrictEqual(Exit.succeed(undefined));
      expect(yield* replyExists(id)).toBe(true);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("[zero.client] circleAgent.react and circleAgent.startChat in connected circles", () => {
  it.effect.each([
    { own: "disconnected", host: "active" },
    { own: "active", host: "gone" },
  ] as const)(
    "refuses agent reactions and a chat handoff in a read-only copy (own $own, host $host)",
    (peers) =>
      Effect.gen(function* () {
        const postId = yield* seedPost();
        const replyId = yield* seedReply(postId);

        yield* connectAllHandsAsPeer(peers);

        const { exits, ids } = yield* agentHandoffWrites({ postId, replyId });

        expect(exits).toStrictEqual({
          postReaction: Exit.fail(new ConnectCircleReadOnlyError()),
          replyReaction: Exit.fail(new ConnectCircleReadOnlyError()),
          chat: Exit.fail(new ConnectCircleReadOnlyError()),
        });
        expect(yield* handoffRowCounts(ids)).toStrictEqual({
          postReaction: 0,
          replyReaction: 0,
          chat: 0,
          chatShares: 0,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("writes agent reactions and a chat handoff in a live peer copy", () =>
    Effect.gen(function* () {
      const postId = yield* seedPost();
      const replyId = yield* seedReply(postId);

      yield* connectAllHandsAsPeer({ own: "active", host: "active" });

      const { exits, ids } = yield* agentHandoffWrites({ postId, replyId });

      expect(Record.map(exits, Exit.isSuccess)).toStrictEqual({
        postReaction: true,
        replyReaction: true,
        chat: true,
      });
      expect(yield* handoffRowCounts(ids)).toStrictEqual({
        postReaction: 1,
        replyReaction: 1,
        chat: 1,
        chatShares: 1,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
