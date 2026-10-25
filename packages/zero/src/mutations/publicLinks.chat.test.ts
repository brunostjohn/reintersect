import type { PublicLinkShape } from "@reintersect/effect/types";
import type { SessionCtx } from "#helpers/index";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { PublicLinkNotShareableError } from "@reintersect/effect/errors";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Equal, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  seedDecision,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import {
  circleChatClientMutators,
  postClientMutators,
  publicLinkClientMutators,
} from "#mutations/index";
import { STAGED_MESSAGE_REFUSAL } from "#mutations/stagedMessages";

const MESSAGE_TEXT = "Shipping Thursday works for me.";

interface SendOptions {
  readonly ctx: SessionCtx;
  readonly teamId: string;
  readonly postId?: string;
}

const sendMessage = Effect.fn("test.sendMessage")(function* ({ ctx, teamId, postId }: SendOptions) {
  const createdAt = Date.now();
  const id = createId();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(MESSAGE_TEXT),
      postId,
      postSubscriberId: postId === undefined ? undefined : createId(),
    },
    ctx,
  });

  return id;
});

const createConversation = Effect.fn("test.createConversation")(function* () {
  const postId = createId();
  const createdAt = Date.now();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument("Launch plan"),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

interface ShareOptions {
  readonly ctx: SessionCtx;
  readonly kind: "chatMessage" | "chatConversation" | "decision" | "post";
  readonly sourceId: string;
  readonly shape?: PublicLinkShape;
}

const share = ({ ctx, kind, sourceId, shape }: ShareOptions) => {
  const args = {
    id: createId(),
    kind,
    sourceId,
    includeReplies: false,
    shape,
    token: createId(),
  };

  return runMutator(publicLinkClientMutators.create, { args, ctx }).pipe(Effect.as(args));
};

const readLink = Effect.fn("test.readLink")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.publicLink.findUnique({ where: { id } });
});

const expectNotShareable = (
  exit: Exit.Exit<unknown, unknown>,
  reason: PublicLinkNotShareableError["reason"],
) => expect(Equal.equals(exit, Exit.fail(new PublicLinkNotShareableError({ reason })))).toBe(true);

describe("[zero.client] publicLinks.create for a chat message", () => {
  it.effect(
    "links an unfiled message by its id with no post, leaving its title to the snapshot",
    Effect.fn(
      function* () {
        const messageId = yield* sendMessage({ ctx: BRUNO_CTX, teamId: ALL_HANDS_TEAM_ID });

        const { id, token } = yield* share({
          ctx: AUSTIN_CTX,
          kind: "chatMessage",
          sourceId: messageId,
        });

        expect(yield* readLink(id)).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          kind: "chatMessage",
          token,
          teamId: ALL_HANDS_TEAM_ID,
          messageId,
          postId: null,
          decisionId: null,
          shape: "whole",
          includeReplies: false,
          title: "",
          sourceCountAtSnapshot: 0,
          createdById: AUSTIN_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps one link per message and a link per message of the same conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();
        const first = yield* sendMessage({ ctx: BRUNO_CTX, teamId: ALL_HANDS_TEAM_ID, postId });
        const second = yield* sendMessage({ ctx: BRUNO_CTX, teamId: ALL_HANDS_TEAM_ID, postId });

        yield* share({ ctx: BRUNO_CTX, kind: "chatMessage", sourceId: first });
        yield* share({ ctx: AUSTIN_CTX, kind: "chatMessage", sourceId: first });
        yield* share({ ctx: BRUNO_CTX, kind: "chatMessage", sourceId: second });

        const links = yield* db.publicLink.findMany({ where: { kind: "chatMessage" } });

        expect(links.map(({ messageId }) => messageId).sort()).toEqual([first, second].sort());
        expect(links.every((link) => link.postId === null)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses an internal message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = yield* sendMessage({ ctx: BRUNO_CTX, teamId: ALL_HANDS_TEAM_ID });

        yield* db.teamMessageBoardPostComment.update({
          where: { id: messageId },
          data: { internal: true },
        });

        const exit = yield* share({
          ctx: BRUNO_CTX,
          kind: "chatMessage",
          sourceId: messageId,
        }).pipe(Effect.exit);

        expectNotShareable(exit, "unsupported_message");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a message that is still uploading",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = yield* sendMessage({ ctx: BRUNO_CTX, teamId: ALL_HANDS_TEAM_ID });

        yield* db.teamMessageBoardPostComment.update({
          where: { id: messageId },
          data: { uploadStaged: true },
        });

        const exit = yield* share({
          ctx: BRUNO_CTX,
          kind: "chatMessage",
          sourceId: messageId,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            exit,
            Exit.fail(new NotAllowedException({ message: STAGED_MESSAGE_REFUSAL })),
          ),
        ).toBe(true);
        expect(yield* db.publicLink.findMany({ where: { messageId } })).toEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses messages in external, connected and posts-only circles",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = yield* sendMessage({ ctx: BRUNO_CTX, teamId: ALL_HANDS_TEAM_ID });
        const attempt = share({ ctx: BRUNO_CTX, kind: "chatMessage", sourceId: messageId }).pipe(
          Effect.exit,
        );

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "posts" } });

        const postsOnly = yield* attempt;

        yield* db.team.update({
          where: { id: ALL_HANDS_TEAM_ID },
          data: { kind: "chat", external: true },
        });

        const external = yield* attempt;

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { external: false } });

        const connection = yield* db.teamConnection.create({
          data: { status: "active", secret: { create: { linkNonce: createId() } } },
        });

        yield* db.teamConnectionPeer.create({
          data: {
            connectionId: connection.id,
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: ALL_HANDS_TEAM_ID,
            displayName: "Acme",
          },
        });

        const connected = yield* attempt;

        expectNotShareable(postsOnly, "not_chat");
        expectNotShareable(external, "external_circle");
        expectNotShareable(connected, "external_circle");
        expect(yield* db.publicLink.count({})).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a message in a circle the caller is not in",
    Effect.fn(
      function* () {
        const messageId = yield* sendMessage({ ctx: FABIA_CTX, teamId: FABIA_TEAM_ID });

        const exit = yield* share({
          ctx: BRUNO_CTX,
          kind: "chatMessage",
          sourceId: messageId,
        }).pipe(Effect.exit);

        expect(exit).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] publicLinks.create for a chat conversation", () => {
  it.effect(
    "links the whole conversation only when it is asked for by name, with its message count",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();

        yield* sendMessage({ ctx: BRUNO_CTX, teamId: ALL_HANDS_TEAM_ID, postId });
        yield* db.conversationCard.update({
          where: { id: postId },
          data: { titleText: "Launch plan, round two" },
        });

        const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
          where: { id: postId },
        });
        const { id } = yield* share({
          ctx: AUSTIN_CTX,
          kind: "chatConversation",
          sourceId: postId,
          shape: "whole",
        });

        expect(yield* readLink(id)).toMatchObject({
          kind: "chatConversation",
          shape: "whole",
          teamId: ALL_HANDS_TEAM_ID,
          postId,
          messageId: null,
          title: "Launch plan, round two",
          sourceCountAtSnapshot: counts.commentCount,
          createdById: AUSTIN_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "links only the outcome when no shape is named, with the card revision as the freshness mark",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();
        const named = yield* createConversation();

        yield* db.conversationCard.update({ where: { id: postId }, data: { revision: 6 } });

        const { id } = yield* share({ ctx: BRUNO_CTX, kind: "chatConversation", sourceId: postId });
        const explicit = yield* share({
          ctx: BRUNO_CTX,
          kind: "chatConversation",
          sourceId: named,
          shape: "outcome",
        });

        expect(yield* readLink(id)).toMatchObject({
          kind: "chatConversation",
          shape: "outcome",
          sourceCountAtSnapshot: 6,
          createdById: BRUNO_MEMBER_ID,
        });
        expect(yield* readLink(explicit.id)).toMatchObject({ shape: "outcome" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps one link per conversation whatever the shape asked for",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();

        const first = yield* share({ ctx: BRUNO_CTX, kind: "chatConversation", sourceId: postId });

        yield* share({
          ctx: AUSTIN_CTX,
          kind: "chatConversation",
          sourceId: postId,
          shape: "whole",
        });

        const links = yield* db.publicLink.findMany({ where: { postId } });

        expect(links).toHaveLength(1);
        expect(links[0]).toMatchObject({ id: first.id, shape: "outcome" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a conversation merged into another and one without a card",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const merged = yield* createConversation();
        const target = yield* createConversation();
        const bare = yield* createConversation();

        yield* db.teamMessageBoardPost.update({
          where: { id: merged },
          data: { mergedIntoPostId: target },
        });
        yield* db.conversationCard.delete({ where: { id: bare } });

        const mergedExit = yield* share({
          ctx: BRUNO_CTX,
          kind: "chatConversation",
          sourceId: merged,
        }).pipe(Effect.exit);
        const bareExit = yield* share({
          ctx: BRUNO_CTX,
          kind: "chatConversation",
          sourceId: bare,
        }).pipe(Effect.exit);

        expectNotShareable(mergedExit, "no_conversation");
        expectNotShareable(bareExit, "no_conversation");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses conversations in posts-only circles",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "posts" } });

        const exit = yield* share({
          ctx: BRUNO_CTX,
          kind: "chatConversation",
          sourceId: postId,
        }).pipe(Effect.exit);

        expectNotShareable(exit, "not_chat");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const createMadeConversation = Effect.fn("test.createMadeConversation")(function* (
  fromChat: boolean,
) {
  const db = yield* PrismaService;
  const postId = yield* createConversation();

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: { fromChat, authorId: CIRCLE_AGENT_ACTOR_ID },
  });

  return postId;
});

describe("[zero.client] publicLinks.create for the Decision of a made conversation", () => {
  it.effect(
    "links the Decision of a conversation Reintersect made from chat, and still no post link",
    Effect.fn(
      function* () {
        const postId = yield* createMadeConversation(true);
        const decisionId = yield* seedDecision({ postId, titleText: "Ship on Thursday" });

        const decision = yield* share({ ctx: AUSTIN_CTX, kind: "decision", sourceId: postId });
        const post = yield* share({ ctx: AUSTIN_CTX, kind: "post", sourceId: postId }).pipe(
          Effect.exit,
        );

        expect(yield* readLink(decision.id)).toMatchObject({
          kind: "decision",
          shape: "whole",
          teamId: ALL_HANDS_TEAM_ID,
          postId,
          decisionId,
          title: "Ship on Thursday",
          createdById: AUSTIN_MEMBER_ID,
        });
        expectNotShareable(post, "unsupported_post");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses the Decision of an agent post that did not come from chat, and of a merged one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const agentPost = yield* createMadeConversation(false);
        const merged = yield* createMadeConversation(true);
        const target = yield* createConversation();

        yield* seedDecision({ postId: agentPost, titleText: "Ship on Thursday" });
        yield* seedDecision({ postId: merged, titleText: "Ship on Friday" });
        yield* db.teamMessageBoardPost.update({
          where: { id: merged },
          data: { mergedIntoPostId: target },
        });

        const agentExit = yield* share({
          ctx: BRUNO_CTX,
          kind: "decision",
          sourceId: agentPost,
        }).pipe(Effect.exit);
        const mergedExit = yield* share({
          ctx: BRUNO_CTX,
          kind: "decision",
          sourceId: merged,
        }).pipe(Effect.exit);

        expectNotShareable(agentExit, "unsupported_post");
        expectNotShareable(mergedExit, "no_conversation");
        expect(yield* db.publicLink.count({})).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] publicLinks.rotate for chat links", () => {
  it.effect(
    "switches a conversation link to the outcome and back, keeping the shape when none is given",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();
        const link = yield* share({
          ctx: BRUNO_CTX,
          kind: "chatConversation",
          sourceId: postId,
          shape: "whole",
        });

        yield* db.conversationCard.update({ where: { id: postId }, data: { revision: 3 } });
        yield* runMutator(publicLinkClientMutators.rotate, {
          args: { id: link.id, includeReplies: false, shape: "outcome", token: createId() },
          ctx: AUSTIN_CTX,
        });

        const outcome = yield* readLink(link.id);

        yield* runMutator(publicLinkClientMutators.rotate, {
          args: { id: link.id, includeReplies: false, token: createId() },
          ctx: BRUNO_CTX,
        });

        const kept = yield* readLink(link.id);

        yield* runMutator(publicLinkClientMutators.rotate, {
          args: { id: link.id, includeReplies: false, shape: "whole", token: createId() },
          ctx: BRUNO_CTX,
        });

        expect(outcome).toMatchObject({
          shape: "outcome",
          sourceCountAtSnapshot: 3,
          createdById: AUSTIN_MEMBER_ID,
        });
        expect(kept).toMatchObject({ shape: "outcome", createdById: BRUNO_MEMBER_ID });
        expect(yield* readLink(link.id)).toMatchObject({ shape: "whole" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "never turns an outcome link into the whole conversation unless whole is named",
    Effect.fn(
      function* () {
        const postId = yield* createConversation();
        const link = yield* share({ ctx: BRUNO_CTX, kind: "chatConversation", sourceId: postId });

        yield* runMutator(publicLinkClientMutators.rotate, {
          args: { id: link.id, includeReplies: true, token: createId() },
          ctx: AUSTIN_CTX,
        });

        expect(yield* readLink(link.id)).toMatchObject({
          shape: "outcome",
          includeReplies: false,
          createdById: AUSTIN_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to update the link of a conversation that was merged away",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();
        const target = yield* createConversation();
        const link = yield* share({ ctx: BRUNO_CTX, kind: "chatConversation", sourceId: postId });

        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: { mergedIntoPostId: target },
        });

        const exit = yield* runMutator(publicLinkClientMutators.rotate, {
          args: { id: link.id, includeReplies: false, token: createId() },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expectNotShareable(exit, "no_conversation");
        expect(yield* readLink(link.id)).toMatchObject({ token: link.token });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "never copies the raw message into a message link's title on update",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = yield* sendMessage({ ctx: BRUNO_CTX, teamId: ALL_HANDS_TEAM_ID });
        const link = yield* share({ ctx: BRUNO_CTX, kind: "chatMessage", sourceId: messageId });

        yield* db.teamMessageBoardPostComment.update({
          where: { id: messageId },
          data: { content: textDocument("Friday instead.") },
        });
        yield* runMutator(publicLinkClientMutators.rotate, {
          args: { id: link.id, includeReplies: false, token: createId() },
          ctx: BRUNO_CTX,
        });

        expect(yield* readLink(link.id)).toMatchObject({
          kind: "chatMessage",
          messageId,
          title: "",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets only the sharer and circle admins widen a conversation link or update a whole one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();
        const link = yield* share({
          ctx: BRUNO_CTX,
          kind: "chatConversation",
          sourceId: postId,
          shape: "whole",
        });

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: AUSTIN_MEMBER_ID },
          data: { role: "member" },
        });
        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { role: "admin" },
        });

        const rotate = (ctx: SessionCtx, shape?: PublicLinkShape) =>
          runMutator(publicLinkClientMutators.rotate, {
            args: { id: link.id, includeReplies: false, shape, token: createId() },
            ctx,
          }).pipe(Effect.exit);

        expectNotShareable(yield* rotate(AUSTIN_CTX, "whole"), "not_owner");
        expectNotShareable(yield* rotate(AUSTIN_CTX), "not_owner");
        expect(yield* readLink(link.id)).toMatchObject({
          token: link.token,
          createdById: BRUNO_MEMBER_ID,
        });

        expect(Exit.isSuccess(yield* rotate(FABIA_CTX))).toBe(true);
        expect(yield* readLink(link.id)).toMatchObject({
          shape: "whole",
          createdById: FABIA_MEMBER_ID,
        });

        expect(Exit.isSuccess(yield* rotate(AUSTIN_CTX, "outcome"))).toBe(true);
        expect(yield* readLink(link.id)).toMatchObject({
          shape: "outcome",
          createdById: AUSTIN_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets any member stop a whole conversation link someone else made",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();
        const link = yield* share({
          ctx: BRUNO_CTX,
          kind: "chatConversation",
          sourceId: postId,
          shape: "whole",
        });

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: AUSTIN_MEMBER_ID },
          data: { role: "member" },
        });
        yield* runMutator(publicLinkClientMutators.stop, {
          args: { id: link.id },
          ctx: AUSTIN_CTX,
        });

        expect(yield* readLink(link.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] publicLinks.stop for chat links", () => {
  it.effect(
    "lets any member of the circle stop a message link and refuses people outside it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const first = yield* sendMessage({ ctx: BRUNO_CTX, teamId: ALL_HANDS_TEAM_ID });
        const second = yield* sendMessage({ ctx: BRUNO_CTX, teamId: ALL_HANDS_TEAM_ID });
        const stopped = yield* share({ ctx: BRUNO_CTX, kind: "chatMessage", sourceId: first });
        const kept = yield* share({ ctx: BRUNO_CTX, kind: "chatMessage", sourceId: second });

        yield* runMutator(publicLinkClientMutators.stop, {
          args: { id: stopped.id },
          ctx: FABIA_CTX,
        });
        yield* db.teamMember.deleteMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
        });

        const outsider = yield* runMutator(publicLinkClientMutators.stop, {
          args: { id: kept.id },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(yield* readLink(stopped.id)).toBeNull();
        expect(outsider).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* readLink(kept.id)).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "removes a message link when its message is deleted",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = yield* sendMessage({ ctx: BRUNO_CTX, teamId: ALL_HANDS_TEAM_ID });
        const link = yield* share({ ctx: BRUNO_CTX, kind: "chatMessage", sourceId: messageId });

        yield* db.teamMessageBoardPostComment.delete({ where: { id: messageId } });

        expect(yield* readLink(link.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
