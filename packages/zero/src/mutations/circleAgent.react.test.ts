import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  createAllDbsLayer,
  runMutator,
  runTransaction,
  validParagraphContent,
} from "#__test__/index";
import { circleAgentMutators } from "#mutations/index";

const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const ensureAgentActor = Effect.fn("test.ensureAgentActor")(function* () {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });
});

const seedReply = Effect.fn("test.seedReply")(function* () {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      authorId: FABIA_MEMBER_ID,
      content: validParagraphContent,
    },
  });

  return reply.id;
});

interface ReactArgsOptions {
  readonly target: "post" | "reply";
  readonly targetId: string;
  readonly emoji: string;
  readonly id?: string;
}

const reactArgs = ({ target, targetId, emoji, id = createId() }: ReactArgsOptions) => ({
  id,
  target,
  targetId,
  emoji,
  createdAt: Date.now(),
});

describe("[zero.client] circleAgent.react", () => {
  it.effect(
    "records a post reaction as the circle agent with no team member author",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor();

        const args = reactArgs({
          target: "post",
          targetId: ALL_HANDS_DISCUSSION_POST_ID,
          emoji: "🎉",
        });
        const result = yield* runMutator(circleAgentMutators.react, { args, ctx: fabia }).pipe(
          Effect.exit,
        );

        expect(Exit.isSuccess(result)).toBe(true);
        expect(
          yield* db.teamMessageBoardPostReaction.findUniqueOrThrow({ where: { id: args.id } }),
        ).toMatchObject({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          emoji: "🎉",
          actorId: CIRCLE_AGENT_ACTOR_ID,
          createdByTeamMemberId: null,
          anchor: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes one row per emoji across replays and repeated attempts",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor();

        const first = reactArgs({
          target: "post",
          targetId: ALL_HANDS_DISCUSSION_POST_ID,
          emoji: "👀",
        });
        const retry = { ...first, createdAt: first.createdAt + 1 };
        const second = reactArgs({
          target: "post",
          targetId: ALL_HANDS_DISCUSSION_POST_ID,
          emoji: "👀",
        });
        const other = reactArgs({
          target: "post",
          targetId: ALL_HANDS_DISCUSSION_POST_ID,
          emoji: "🙌",
        });

        const results = yield* Effect.forEach([first, retry, second, other], (args) =>
          runTransaction(circleAgentMutators.react.effect({ args, ctx: fabia })),
        );

        expect(results).toStrictEqual([
          { created: true },
          { created: false },
          { created: false },
          { created: true },
        ]);

        const rows = yield* db.teamMessageBoardPostReaction.findMany({
          where: { postId: ALL_HANDS_DISCUSSION_POST_ID, actorId: CIRCLE_AGENT_ACTOR_ID },
        });

        expect(rows.map(({ id }) => id).sort()).toStrictEqual([first.id, other.id].sort());
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "records a reply reaction as the circle agent",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor();

        const replyId = yield* seedReply();
        const args = reactArgs({ target: "reply", targetId: replyId, emoji: "🙏" });

        const results = yield* Effect.forEach([args, { ...args, id: createId() }], (attempt) =>
          runTransaction(circleAgentMutators.react.effect({ args: attempt, ctx: fabia })),
        );

        expect(results).toStrictEqual([{ created: true }, { created: false }]);
        expect(
          yield* db.teamMessageBoardPostCommentReaction.findMany({ where: { commentId: replyId } }),
        ).toMatchObject([
          {
            id: args.id,
            emoji: "🙏",
            actorId: CIRCLE_AGENT_ACTOR_ID,
            createdByTeamMemberId: null,
          },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a target in a circle the member can't reach",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor();

        const args = reactArgs({ target: "post", targetId: testPostId(0), emoji: "🎉" });
        const result = yield* runMutator(circleAgentMutators.react, { args, ctx: fabia }).pipe(
          Effect.exit,
        );

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(
          yield* db.teamMessageBoardPostReaction.count({
            where: { actorId: CIRCLE_AGENT_ACTOR_ID },
          }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
