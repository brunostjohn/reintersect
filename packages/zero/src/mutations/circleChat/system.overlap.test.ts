import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Exit, Order, Ref } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  createContentWithPersonMention,
  runMutator,
  runTransaction,
} from "#__test__/index";
import {
  SharedConversationExternalCircleError,
  SharedConversationOtherWorkspaceError,
  SharedConversationPrivateCircleError,
  sharedConversationIds,
} from "#mutations/circleChat/system.overlap";
import { circleChatSystemMutators, postClientMutators } from "#mutations/index";

const ensureAgentActor = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });
});

const makePublic = Effect.fn("test.makePublic")(function* (teamId: string) {
  const db = yield* PrismaService;

  yield* db.team.update({ where: { id: teamId }, data: { visibility: "public" } });
});

const createConversation = Effect.fn("test.createConversation")(function* (
  title: string,
  teamSlug: string,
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

interface OpenArgsOptions {
  readonly homeTeamId: string;
  readonly homePostId: string;
  readonly otherTeamId: string;
  readonly otherPostId: string;
}

const OPENER = createContentWithPersonMention(FABIA_MEMBER_ID);

const POINTER_HOME = textDocument("Started a shared thread for this.");

const POINTER_OTHER = textDocument("Started a shared thread in All Hands.");

const openArgs = (options: OpenArgsOptions) => ({
  ...options,
  organizationId: REINTERSECT_ORG_ID,
  plannedPostId: createId(),
  title: "Pricing page launch",
  opener: OPENER,
  mentionedMemberIds: [FABIA_MEMBER_ID],
  turnId: createId(),
  detectionId: createId(),
  pointerHome: POINTER_HOME,
  pointerOther: POINTER_OTHER,
});

const seedPublicPair = Effect.gen(function* () {
  yield* ensureAgentActor;
  yield* makePublic(ALL_HANDS_TEAM_ID);
  yield* makePublic(BRUNO_TEAM_ID);

  const homePostId = yield* createConversation("Pricing page hero", "all-hands");
  const otherPostId = yield* createConversation("Pricing copy", "bruno-only");

  return {
    homeTeamId: ALL_HANDS_TEAM_ID,
    homePostId,
    otherTeamId: BRUNO_TEAM_ID,
    otherPostId,
  };
});

const tracingLocks = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  locks: Ref.Ref<ReadonlyArray<string>>,
) =>
  Effect.flatMap(TransactionService, (tx) =>
    Effect.provideService(effect, TransactionService, {
      ...tx,
      lockForUpdate: (target) =>
        Ref.update(locks, Array.append(`${target.table}:${target.id}`)).pipe(
          Effect.andThen(tx.lockForUpdate(target)),
        ),
    }),
  );

describe("[zero.system] circleChat.openSharedConversation", () => {
  it.effect(
    "creates the conversation, its opener and a pointer in each source conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const pair = yield* seedPublicPair;
        const args = openArgs(pair);
        const ids = sharedConversationIds(args.plannedPostId);
        const opened = yield* runTransaction(
          circleChatSystemMutators.openSharedConversation.effect({ args, ctx: BRUNO_CTX }),
        );
        const conversation = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: args.plannedPostId },
          select: { teamId: true, authorId: true, fromChat: true, aiGeneratedTitle: true },
        });
        const card = yield* db.conversationCard.findUniqueOrThrow({
          where: { id: args.plannedPostId },
          select: { teamId: true, titleText: true, titleSource: true },
        });
        const messages = yield* db.teamMessageBoardPostComment.findMany({
          where: {
            id: {
              in: [ids.openerMessageId, ids.pointerMessageIds.home, ids.pointerMessageIds.other],
            },
          },
          select: { id: true, teamId: true, postId: true, authorId: true, content: true },
        });
        const proactive = yield* db.proactiveMessage.findMany({
          where: {
            messageId: {
              in: [ids.openerMessageId, ids.pointerMessageIds.home, ids.pointerMessageIds.other],
            },
          },
          select: {
            id: true,
            messageId: true,
            teamId: true,
            kind: true,
            postId: true,
            relatedPostId: true,
            turnId: true,
            citations: true,
            mentionedMemberIds: true,
          },
        });
        const entries = yield* db.circleStreamEntry.findMany({
          where: {
            messageId: {
              in: [ids.openerMessageId, ids.pointerMessageIds.home, ids.pointerMessageIds.other],
            },
          },
          select: { messageId: true, teamId: true, kind: true },
        });

        expect(opened).toEqual({
          postId: args.plannedPostId,
          openerMessageId: ids.openerMessageId,
          pointerMessageIds: ids.pointerMessageIds,
        });
        expect(conversation).toEqual({
          teamId: pair.homeTeamId,
          authorId: CIRCLE_AGENT_ACTOR_ID,
          fromChat: true,
          aiGeneratedTitle: args.title,
        });
        expect(card).toEqual({
          teamId: pair.homeTeamId,
          titleText: args.title,
          titleSource: "machine",
        });
        expect(messages).toEqual(
          expect.arrayContaining([
            {
              id: ids.openerMessageId,
              teamId: pair.homeTeamId,
              postId: args.plannedPostId,
              authorId: CIRCLE_AGENT_ACTOR_ID,
              content: OPENER,
            },
            {
              id: ids.pointerMessageIds.home,
              teamId: pair.homeTeamId,
              postId: pair.homePostId,
              authorId: CIRCLE_AGENT_ACTOR_ID,
              content: POINTER_HOME,
            },
            {
              id: ids.pointerMessageIds.other,
              teamId: pair.otherTeamId,
              postId: pair.otherPostId,
              authorId: CIRCLE_AGENT_ACTOR_ID,
              content: POINTER_OTHER,
            },
          ]),
        );
        expect(messages).toHaveLength(3);
        expect(proactive).toEqual(
          expect.arrayContaining([
            {
              id: ids.openerProactiveId,
              messageId: ids.openerMessageId,
              teamId: pair.homeTeamId,
              kind: "overlap",
              postId: args.plannedPostId,
              relatedPostId: pair.otherPostId,
              turnId: args.turnId,
              citations: [],
              mentionedMemberIds: [FABIA_MEMBER_ID],
            },
            {
              id: ids.pointerProactiveIds.home,
              messageId: ids.pointerMessageIds.home,
              teamId: pair.homeTeamId,
              kind: "overlap",
              postId: pair.homePostId,
              relatedPostId: args.plannedPostId,
              turnId: args.turnId,
              citations: [],
              mentionedMemberIds: [],
            },
            {
              id: ids.pointerProactiveIds.other,
              messageId: ids.pointerMessageIds.other,
              teamId: pair.otherTeamId,
              kind: "overlap",
              postId: pair.otherPostId,
              relatedPostId: args.plannedPostId,
              turnId: args.turnId,
              citations: [],
              mentionedMemberIds: [],
            },
          ]),
        );
        expect(proactive).toHaveLength(3);
        expect(entries).toEqual(
          expect.arrayContaining([
            { messageId: ids.openerMessageId, teamId: pair.homeTeamId, kind: "message" },
            { messageId: ids.pointerMessageIds.home, teamId: pair.homeTeamId, kind: "message" },
            { messageId: ids.pointerMessageIds.other, teamId: pair.otherTeamId, kind: "message" },
          ]),
        );
        expect(entries).toHaveLength(3);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns the same ids without writing again when the conversation already exists",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const pair = yield* seedPublicPair;
        const args = openArgs(pair);
        const first = yield* runTransaction(
          circleChatSystemMutators.openSharedConversation.effect({ args, ctx: BRUNO_CTX }),
        );
        const second = yield* runTransaction(
          circleChatSystemMutators.openSharedConversation.effect({ args, ctx: BRUNO_CTX }),
        );

        expect(second).toEqual(first);
        expect(
          yield* db.proactiveMessage.count({
            where: { OR: [{ postId: args.plannedPostId }, { relatedPostId: args.plannedPostId }] },
          }),
        ).toBe(3);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "locks both circles lowest id first",
    Effect.fn(
      function* () {
        const pair = yield* seedPublicPair;
        const locks = yield* Ref.make<ReadonlyArray<string>>([]);

        expect(Order.greaterThan(Order.string)(pair.homeTeamId, pair.otherTeamId)).toBe(true);

        yield* runTransaction(
          tracingLocks(
            circleChatSystemMutators.openSharedConversation.effect({
              args: openArgs(pair),
              ctx: BRUNO_CTX,
            }),
            locks,
          ),
        );

        const recorded = yield* Ref.get(locks);

        expect(Array.take(recorded, 2)).toEqual([
          `Team:${pair.otherTeamId}`,
          `Team:${pair.homeTeamId}`,
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a circle from another workspace and writes nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const pair = yield* seedPublicPair;
        const sandbox = yield* db.team.create({
          data: {
            head: { create: { createdAt: new Date() } },
            name: "Sandbox design",
            emoji: "🎨",
            slug: "sandbox-design",
            orgId: SANDBOX_ORG_ID,
            visibility: "public",
          },
        });
        const args = openArgs({ ...pair, otherTeamId: sandbox.id });
        const result = yield* runMutator(circleChatSystemMutators.openSharedConversation, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new SharedConversationOtherWorkspaceError({ teamId: sandbox.id })),
        );
        expect(
          yield* db.teamMessageBoardPost.findUnique({ where: { id: args.plannedPostId } }),
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a private circle and writes nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const pair = yield* seedPublicPair;

        yield* db.team.update({ where: { id: BRUNO_TEAM_ID }, data: { visibility: "private" } });

        const args = openArgs(pair);
        const result = yield* runMutator(circleChatSystemMutators.openSharedConversation, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new SharedConversationPrivateCircleError({ teamId: BRUNO_TEAM_ID })),
        );
        expect(
          yield* db.teamMessageBoardPost.findUnique({ where: { id: args.plannedPostId } }),
        ).toBeNull();
        expect(
          yield* db.proactiveMessage.count({ where: { relatedPostId: args.plannedPostId } }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses an external circle and writes nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const pair = yield* seedPublicPair;

        yield* db.team.update({ where: { id: BRUNO_TEAM_ID }, data: { external: true } });

        const args = openArgs(pair);
        const result = yield* runMutator(circleChatSystemMutators.openSharedConversation, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new SharedConversationExternalCircleError({ teamId: BRUNO_TEAM_ID })),
        );
        expect(
          yield* db.teamMessageBoardPost.findUnique({ where: { id: args.plannedPostId } }),
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a connected circle and writes nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const pair = yield* seedPublicPair;
        const connection = yield* db.teamConnection.create({
          data: { status: "active", secret: { create: { linkNonce: createId() } } },
        });

        yield* db.teamConnectionPeer.create({
          data: {
            connectionId: connection.id,
            kind: "reintersect",
            role: "peer",
            status: "active",
            teamId: BRUNO_TEAM_ID,
            displayName: "Orbit Labs",
          },
        });

        const args = openArgs(pair);
        const result = yield* runMutator(circleChatSystemMutators.openSharedConversation, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new SharedConversationExternalCircleError({ teamId: BRUNO_TEAM_ID })),
        );
        expect(
          yield* db.proactiveMessage.count({ where: { relatedPostId: args.plannedPostId } }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
