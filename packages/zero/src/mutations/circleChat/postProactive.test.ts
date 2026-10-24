import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  createContentWithPersonMention,
  runMutator,
  runTransaction,
} from "#__test__/index";
import { circleChatSystemMutators, postClientMutators } from "#mutations/index";

const ensureAgentActor = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });
});

const createConversation = Effect.fn("test.createConversation")(function* (
  title: string,
  teamSlug = "all-hands",
) {
  const postId = createId();
  const createdAt = Date.now();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug,
      title: textDocument(title),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

interface PostOptions {
  readonly postId: string | null;
  readonly relatedPostId: string | null;
}

const post = Effect.fn("test.postProactive")(function* ({ postId, relatedPostId }: PostOptions) {
  const createdAt = Date.now();
  const ids = { proactiveId: createId(), messageId: createId() };

  yield* runMutator(circleChatSystemMutators.postProactive, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      ...ids,
      entryId: createUlid(createdAt),
      createdAt,
      content: textDocument("This sounded agreed a while ago."),
      kind: "stuck",
      postId,
      decisionId: "decision-that-does-not-exist",
      relatedPostId,
      citations: ["message-1"],
    },
    ctx: BRUNO_CTX,
  });

  return ids;
});

interface RichArgsOptions {
  readonly postId: string;
  readonly replyToMessageId: string;
  readonly teamId?: string;
}

const richArgs = ({ postId, replyToMessageId, teamId = ALL_HANDS_TEAM_ID }: RichArgsOptions) => {
  const createdAt = Date.now();

  return {
    teamId,
    proactiveId: createId(),
    messageId: createId(),
    entryId: createUlid(createdAt),
    createdAt,
    content: createContentWithPersonMention(FABIA_MEMBER_ID),
    kind: "who_knows" as const,
    postId,
    decisionId: null,
    relatedPostId: null,
    citations: [],
    replyToMessageId,
    anchorMessageId: replyToMessageId,
    turnId: createId(),
    mentionedMemberIds: [FABIA_MEMBER_ID, FABIA_MEMBER_ID],
  };
};

describe("[zero.system] circleChat.postProactive", () => {
  it.effect(
    "posts an unfiled machine message with its stream entry and proactive record",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor;

        const posted = yield* post({ postId: null, relatedPostId: null });
        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: posted.messageId },
          select: { postId: true, teamId: true, filing: true, authorId: true },
        });
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({
          where: { messageId: posted.messageId },
          select: { kind: true, teamId: true },
        });
        const proactive = yield* db.proactiveMessage.findUniqueOrThrow({
          where: { id: posted.proactiveId },
          select: { kind: true, postId: true, decisionId: true, citations: true },
        });

        expect(message).toEqual({
          postId: null,
          teamId: ALL_HANDS_TEAM_ID,
          filing: "machine",
          authorId: CIRCLE_AGENT_ACTOR_ID,
        });
        expect(entry).toEqual({ kind: "message", teamId: ALL_HANDS_TEAM_ID });
        expect(proactive).toEqual({
          kind: "stuck",
          postId: null,
          decisionId: null,
          citations: ["message-1"],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "files the message into its conversation and keeps a related conversation from the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor;

        const conversation = yield* createConversation("Launch checklist");
        const related = yield* createConversation("Launch email");
        const posted = yield* post({ postId: conversation, relatedPostId: related });
        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: posted.messageId },
          select: { postId: true },
        });
        const proactive = yield* db.proactiveMessage.findUniqueOrThrow({
          where: { id: posted.proactiveId },
          select: { postId: true, relatedPostId: true },
        });

        expect(message).toEqual({ postId: conversation });
        expect(proactive).toEqual({ postId: conversation, relatedPostId: related });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "links a related conversation from another circle in the same workspace, never another workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor;

        const conversation = yield* createConversation("Pricing page hero");
        const elsewhere = yield* createConversation("Hero copy", "bruno-only");
        const foreign = yield* createConversation("Hero copy at Sandbox", "bruno-only");
        const sandbox = yield* db.team.create({
          data: {
            head: { create: { createdAt: new Date() } },
            name: "Sandbox design",
            emoji: "🎨",
            slug: "sandbox-design",
            orgId: SANDBOX_ORG_ID,
          },
        });

        yield* db.conversationCard.update({ where: { id: foreign }, data: { teamId: sandbox.id } });

        const sameWorkspace = yield* post({ postId: conversation, relatedPostId: elsewhere });
        const otherWorkspace = yield* post({ postId: conversation, relatedPostId: foreign });
        const related = yield* db.proactiveMessage.findMany({
          where: { id: { in: [sameWorkspace.proactiveId, otherWorkspace.proactiveId] } },
          select: { id: true, relatedPostId: true },
        });

        expect(related).toEqual(
          expect.arrayContaining([
            { id: sameWorkspace.proactiveId, relatedPostId: elsewhere },
            { id: otherWorkspace.proactiveId, relatedPostId: null },
          ]),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "stores the rich document with its reply target, anchor, turn and mentions",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor;

        const conversation = yield* createConversation("Deploy checklist");
        const asked = yield* post({ postId: null, relatedPostId: null });
        const rich = richArgs({ postId: conversation, replyToMessageId: asked.messageId });
        const posted = yield* runTransaction(
          circleChatSystemMutators.postProactive.effect({ args: rich, ctx: BRUNO_CTX }),
        );
        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: rich.messageId },
          select: { content: true, postId: true, replyToMessageId: true, authorId: true },
        });
        const proactive = yield* db.proactiveMessage.findUniqueOrThrow({
          where: { id: rich.proactiveId },
          select: {
            kind: true,
            postId: true,
            anchorMessageId: true,
            turnId: true,
            mentionedMemberIds: true,
          },
        });

        expect(posted.messageId).toBe(rich.messageId);
        expect(message).toEqual({
          content: createContentWithPersonMention(FABIA_MEMBER_ID),
          postId: conversation,
          replyToMessageId: asked.messageId,
          authorId: CIRCLE_AGENT_ACTOR_ID,
        });
        expect(proactive).toEqual({
          kind: "who_knows",
          postId: conversation,
          anchorMessageId: asked.messageId,
          turnId: rich.turnId,
          mentionedMemberIds: [FABIA_MEMBER_ID],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "defaults the new optional fields when an older caller leaves them out",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor;

        const posted = yield* post({ postId: null, relatedPostId: null });
        const proactive = yield* db.proactiveMessage.findUniqueOrThrow({
          where: { id: posted.proactiveId },
          select: { anchorMessageId: true, turnId: true, mentionedMemberIds: true },
        });
        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: posted.messageId },
          select: { replyToMessageId: true },
        });

        expect(proactive).toEqual({ anchorMessageId: null, turnId: null, mentionedMemberIds: [] });
        expect(message).toEqual({ replyToMessageId: null });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a reply target from another circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor;

        const conversation = yield* createConversation("Bruno's notes", "bruno-only");
        const elsewhere = yield* post({ postId: null, relatedPostId: null });
        const result = yield* runMutator(circleChatSystemMutators.postProactive, {
          args: richArgs({
            postId: conversation,
            replyToMessageId: elsewhere.messageId,
            teamId: BRUNO_TEAM_ID,
          }),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(
          yield* db.proactiveMessage.count({
            where: { teamId: BRUNO_TEAM_ID, kind: "who_knows" },
          }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
