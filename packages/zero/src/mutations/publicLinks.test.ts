import type { PublicLinkKind } from "@reintersect/effect/types";
import type { SessionCtx } from "#helpers/index";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { PublicLinkNotShareableError } from "@reintersect/effect/errors";
import { Effect, Equal, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  AUSTIN_CTX,
  at,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  seedAppConversation,
  seedAppStream,
  seedConversation,
  seedDecision,
  validParagraphContent,
} from "#__test__/index";
import { aiClientMutators, publicLinkClientMutators } from "#mutations/index";

const RETRO_TITLE = "Launch retro: what we should keep for the next release";

interface ShareOptions {
  readonly ctx: SessionCtx;
  readonly kind: PublicLinkKind;
  readonly sourceId: string;
  readonly includeReplies?: boolean;
  readonly includePeople?: boolean;
}

const share = ({ ctx, kind, sourceId, includeReplies = true, includePeople }: ShareOptions) => {
  const args = { id: createId(), kind, sourceId, includeReplies, includePeople, token: createId() };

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

const sandboxCtx = Effect.gen(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID };
});

const seedBrunoChat = Effect.gen(function* () {
  const db = yield* PrismaService;

  const conversationId = yield* seedConversation({
    memberId: BRUNO_MEMBER_ID,
    lastMessageAt: at(1),
  });

  yield* db.memberAgentConversation.update({
    where: { id: conversationId },
    data: { state: { upsert: { create: { eventCount: 7 }, update: { eventCount: 7 } } } },
  });

  return conversationId;
});

describe("[zero.client] publicLinks.create", () => {
  it.effect(
    "inserts a post link with the post title, circle and reply count at the snapshot",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMessageBoardPost.update({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
          data: {
            counts: { upsert: { create: { commentCount: 4 }, update: { commentCount: 4 } } },
          },
        });

        const { id, token } = yield* share({
          ctx: AUSTIN_CTX,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });

        expect(yield* readLink(id)).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          kind: "post",
          token,
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          decisionId: null,
          agentConversationId: null,
          includeReplies: true,
          title: RETRO_TITLE,
          sourceCountAtSnapshot: 4,
          createdById: AUSTIN_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "inserts a decision link for the current decision version without replies",
    Effect.fn(
      function* () {
        const decisionId = yield* seedDecision({
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          titleText: "Freeze copy a day earlier",
        });

        const { id } = yield* share({
          ctx: AUSTIN_CTX,
          kind: "decision",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });

        expect(yield* readLink(id)).toMatchObject({
          kind: "decision",
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          decisionId,
          includeReplies: false,
          title: "Freeze copy a day earlier",
          sourceCountAtSnapshot: 0,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "inserts an agent chat link for the owner with the event count at the snapshot",
    Effect.fn(
      function* () {
        const conversationId = yield* seedBrunoChat;

        const { id } = yield* share({
          ctx: BRUNO_CTX,
          kind: "agentChat",
          sourceId: conversationId,
        });

        expect(yield* readLink(id)).toMatchObject({
          kind: "agentChat",
          teamId: null,
          postId: null,
          decisionId: null,
          agentConversationId: conversationId,
          includeReplies: false,
          title: `Conversation ${conversationId}`,
          sourceCountAtSnapshot: 7,
          createdById: BRUNO_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the existing link when the same source is shared again",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const first = yield* share({
          ctx: AUSTIN_CTX,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });

        yield* share({ ctx: BRUNO_CTX, kind: "post", sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID });

        const links = yield* db.publicLink.findMany({
          where: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });

        expect(links).toMatchObject([{ id: first.id, token: first.token }]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses posts in external circles",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { external: true } });

        const exit = yield* share({
          ctx: AUSTIN_CTX,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        }).pipe(Effect.exit);

        expectNotShareable(exit, "external_circle");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses posts in connected circles",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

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

        const exit = yield* share({
          ctx: AUSTIN_CTX,
          kind: "decision",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        }).pipe(Effect.exit);

        expectNotShareable(exit, "external_circle");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses app stream conversations and agent-authored posts",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const appStreamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const appPostId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId,
          lastAppActivityAt: at(2),
        });
        const agentActor = yield* db.actor.create({ data: { id: createId(), kind: "agent" } });
        const agentPost = yield* db.teamMessageBoardPost.create({
          data: {
            teamId: ALL_HANDS_TEAM_ID,
            authorId: agentActor.id,
            title: validParagraphContent,
            content: validParagraphContent,
          },
        });

        const appExit = yield* share({ ctx: AUSTIN_CTX, kind: "post", sourceId: appPostId }).pipe(
          Effect.exit,
        );
        const agentExit = yield* share({
          ctx: AUSTIN_CTX,
          kind: "post",
          sourceId: agentPost.id,
        }).pipe(Effect.exit);

        expectNotShareable(appExit, "unsupported_post");
        expectNotShareable(agentExit, "unsupported_post");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a decision link when the post has no current decision",
    Effect.fn(
      function* () {
        const exit = yield* share({
          ctx: AUSTIN_CTX,
          kind: "decision",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        }).pipe(Effect.exit);

        expectNotShareable(exit, "no_decision");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses an agent chat link for a member who does not own the chat",
    Effect.fn(
      function* () {
        const conversationId = yield* seedBrunoChat;

        const exit = yield* share({
          ctx: FABIA_CTX,
          kind: "agentChat",
          sourceId: conversationId,
        }).pipe(Effect.exit);

        expectNotShareable(exit, "not_owner");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses posts outside the caller's circles and workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const outsideCircle = yield* share({
          ctx: BRUNO_CTX,
          kind: "post",
          sourceId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
        }).pipe(Effect.exit);
        const otherWorkspace = yield* share({
          ctx: yield* sandboxCtx,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        }).pipe(Effect.exit);

        expect(outsideCircle).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(otherWorkspace).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* db.publicLink.count({})).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] publicLinks.rotate", () => {
  it.effect(
    "swaps the token, refreshes the snapshot fields and makes the rotator the sharer",
    Effect.fn(
      function* () {
        yield* seedDecision({ postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, titleText: "First call" });

        const link = yield* share({
          ctx: AUSTIN_CTX,
          kind: "decision",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });
        const nextDecisionId = yield* seedDecision({
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          titleText: "Second call",
        });
        const token = createId();

        yield* runMutator(publicLinkClientMutators.rotate, {
          args: { id: link.id, includeReplies: true, token },
          ctx: BRUNO_CTX,
        });

        expect(yield* readLink(link.id)).toMatchObject({
          token,
          decisionId: nextDecisionId,
          title: "Second call",
          includeReplies: false,
          createdById: BRUNO_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "applies the include replies choice and the current reply count to a post link",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const link = yield* share({
          ctx: AUSTIN_CTX,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          includeReplies: false,
        });

        yield* db.teamMessageBoardPost.update({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
          data: {
            counts: { upsert: { create: { commentCount: 9 }, update: { commentCount: 9 } } },
          },
        });
        yield* runMutator(publicLinkClientMutators.rotate, {
          args: { id: link.id, includeReplies: true, token: createId() },
          ctx: AUSTIN_CTX,
        });

        expect(yield* readLink(link.id)).toMatchObject({
          includeReplies: true,
          sourceCountAtSnapshot: 9,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a member who cannot share the source",
    Effect.fn(
      function* () {
        const conversationId = yield* seedBrunoChat;
        const link = yield* share({ ctx: BRUNO_CTX, kind: "agentChat", sourceId: conversationId });

        const exit = yield* runMutator(publicLinkClientMutators.rotate, {
          args: { id: link.id, includeReplies: false, token: createId() },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expectNotShareable(exit, "not_owner");
        expect(yield* readLink(link.id)).toMatchObject({ token: link.token });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] publicLinks.stop", () => {
  it.effect(
    "lets the sharer stop their link",
    Effect.fn(
      function* () {
        const conversationId = yield* seedBrunoChat;
        const link = yield* share({ ctx: BRUNO_CTX, kind: "agentChat", sourceId: conversationId });

        yield* runMutator(publicLinkClientMutators.stop, { args: { id: link.id }, ctx: BRUNO_CTX });

        expect(yield* readLink(link.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a workspace admin stop a link in a circle they are not in",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const teamMember = yield* db.teamMember.findFirst({
          where: { teamId: FABIA_TEAM_ID, memberId: AUSTIN_MEMBER_ID },
        });
        const link = yield* share({
          ctx: FABIA_CTX,
          kind: "post",
          sourceId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
        });

        yield* runMutator(publicLinkClientMutators.stop, {
          args: { id: link.id },
          ctx: AUSTIN_CTX,
        });

        expect(teamMember).toBeNull();
        expect(yield* readLink(link.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a member who neither shares the source nor administers the workspace",
    Effect.fn(
      function* () {
        const conversationId = yield* seedBrunoChat;
        const link = yield* share({ ctx: BRUNO_CTX, kind: "agentChat", sourceId: conversationId });

        const exit = yield* runMutator(publicLinkClientMutators.stop, {
          args: { id: link.id },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(exit).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* readLink(link.id)).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses the owner of another workspace",
    Effect.fn(
      function* () {
        const link = yield* share({
          ctx: AUSTIN_CTX,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });

        const exit = yield* runMutator(publicLinkClientMutators.stop, {
          args: { id: link.id },
          ctx: yield* sandboxCtx,
        }).pipe(Effect.exit);

        expect(exit).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* readLink(link.id)).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] publicLinks for a passport", () => {
  it.effect(
    "lets the bearer share their own passport, people hidden unless asked",
    Effect.fn(
      function* () {
        const hidden = yield* share({
          ctx: BRUNO_CTX,
          kind: "passport",
          sourceId: BRUNO_MEMBER_ID,
        });
        const again = yield* share({
          ctx: BRUNO_CTX,
          kind: "passport",
          sourceId: BRUNO_MEMBER_ID,
          includePeople: true,
        });

        expect(yield* readLink(hidden.id)).toMatchObject({
          kind: "passport",
          token: hidden.token,
          passportMemberId: BRUNO_MEMBER_ID,
          teamId: null,
          postId: null,
          agentConversationId: null,
          includeReplies: false,
          includePeople: false,
          sourceCountAtSnapshot: 0,
          createdById: BRUNO_MEMBER_ID,
          title: expect.stringMatching(/\S/),
        });
        expect(yield* readLink(again.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to share someone else's passport",
    Effect.fn(
      function* () {
        const exit = yield* share({
          ctx: FABIA_CTX,
          kind: "passport",
          sourceId: BRUNO_MEMBER_ID,
        }).pipe(Effect.exit);

        expectNotShareable(exit, "not_owner");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets only the bearer rotate, keeping the people choice and node count until the freeze",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const link = yield* share({
          ctx: BRUNO_CTX,
          kind: "passport",
          sourceId: BRUNO_MEMBER_ID,
          includePeople: true,
        });
        const kept = createId();

        yield* db.publicLink.update({
          where: { id: link.id },
          data: { sourceCountAtSnapshot: 42 },
        });

        const refused = yield* runMutator(publicLinkClientMutators.rotate, {
          args: { id: link.id, includeReplies: false, token: createId() },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expectNotShareable(refused, "not_owner");

        yield* runMutator(publicLinkClientMutators.rotate, {
          args: { id: link.id, includeReplies: true, token: kept },
          ctx: BRUNO_CTX,
        });

        expect(yield* readLink(link.id)).toMatchObject({
          token: kept,
          includePeople: true,
          includeReplies: false,
          sourceCountAtSnapshot: 42,
        });

        yield* runMutator(publicLinkClientMutators.rotate, {
          args: { id: link.id, includeReplies: false, includePeople: false, token: createId() },
          ctx: BRUNO_CTX,
        });

        expect(yield* readLink(link.id)).toMatchObject({ includePeople: false });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets the bearer or an admin stop it, and nobody else",
    Effect.fn(
      function* () {
        const own = yield* share({ ctx: BRUNO_CTX, kind: "passport", sourceId: BRUNO_MEMBER_ID });

        const colleague = yield* runMutator(publicLinkClientMutators.stop, {
          args: { id: own.id },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(colleague).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* readLink(own.id)).not.toBeNull();

        yield* runMutator(publicLinkClientMutators.stop, { args: { id: own.id }, ctx: BRUNO_CTX });

        expect(yield* readLink(own.id)).toBeNull();

        const fabia = yield* share({ ctx: FABIA_CTX, kind: "passport", sourceId: FABIA_MEMBER_ID });

        yield* runMutator(publicLinkClientMutators.stop, {
          args: { id: fabia.id },
          ctx: AUSTIN_CTX,
        });

        expect(yield* readLink(fabia.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] ai.deleteConversation with a public link", () => {
  it.effect(
    "deletes the chat's public link",
    Effect.fn(
      function* () {
        const conversationId = yield* seedBrunoChat;
        const link = yield* share({ ctx: BRUNO_CTX, kind: "agentChat", sourceId: conversationId });

        yield* runMutator(aiClientMutators.deleteConversation, {
          args: { id: conversationId },
          ctx: BRUNO_CTX,
        });

        expect(yield* readLink(link.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
