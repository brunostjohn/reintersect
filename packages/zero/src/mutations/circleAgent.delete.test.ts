import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import { createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { commentClientMutators } from "#mutations/index";

const bruno = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const austin = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };
const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const notDeletable = new NotAllowedException({
  message: "Only the author or a circle admin can delete this reply",
});

interface SeedReplyOptions {
  authorId: string;
  triggeredByMemberId: string | null;
}

const seedReply = Effect.fn("test.seedReply")(function* ({
  authorId,
  triggeredByMemberId,
}: SeedReplyOptions) {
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
  const reply = yield* db.teamMessageBoardPostComment.create({
    data: { postId: post.id, authorId, triggeredByMemberId, content: validParagraphContent },
  });

  return { postId: post.id, replyId: reply.id };
});

const demoteAustin = Effect.fn("test.demoteAustin")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMember.updateMany({
    where: { teamId: ALL_HANDS_TEAM_ID, memberId: AUSTIN_MEMBER_ID },
    data: { role: "member" },
  });
});

const replyExists = Effect.fn("test.replyExists")(function* (replyId: string) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.findUnique({ where: { id: replyId } });

  return reply !== null;
});

describe("[zero.client] comment.delete for agent replies", () => {
  it.effect(
    "lets the triggering member delete the agent's reply",
    Effect.fn(
      function* () {
        const { replyId } = yield* seedReply({
          authorId: CIRCLE_AGENT_ACTOR_ID,
          triggeredByMemberId: FABIA_MEMBER_ID,
        });

        const result = yield* runMutator(commentClientMutators.delete, {
          args: { id: replyId },
          ctx: fabia,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* replyExists(replyId)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a circle admin delete the agent's reply",
    Effect.fn(
      function* () {
        const { replyId } = yield* seedReply({
          authorId: CIRCLE_AGENT_ACTOR_ID,
          triggeredByMemberId: FABIA_MEMBER_ID,
        });

        const result = yield* runMutator(commentClientMutators.delete, {
          args: { id: replyId },
          ctx: austin,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* replyExists(replyId)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets the circle owner delete the agent's reply",
    Effect.fn(
      function* () {
        const { replyId } = yield* seedReply({
          authorId: CIRCLE_AGENT_ACTOR_ID,
          triggeredByMemberId: FABIA_MEMBER_ID,
        });

        const result = yield* runMutator(commentClientMutators.delete, {
          args: { id: replyId },
          ctx: bruno,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* replyExists(replyId)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses another plain member deleting the agent's reply",
    Effect.fn(
      function* () {
        const { replyId } = yield* seedReply({
          authorId: CIRCLE_AGENT_ACTOR_ID,
          triggeredByMemberId: FABIA_MEMBER_ID,
        });

        yield* demoteAustin();

        const result = yield* runMutator(commentClientMutators.delete, {
          args: { id: replyId },
          ctx: austin,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(notDeletable));
        expect(yield* replyExists(replyId)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves the conversation's decision run in place",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { postId, replyId } = yield* seedReply({
          authorId: CIRCLE_AGENT_ACTOR_ID,
          triggeredByMemberId: FABIA_MEMBER_ID,
        });
        const runId = createId();

        yield* db.teamMessageBoardPostDecisionRun.create({
          data: { id: runId, postId, requestedByMemberId: FABIA_MEMBER_ID, status: "queued" },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: { latestDecisionRunId: runId },
        });

        yield* runMutator(commentClientMutators.delete, { args: { id: replyId }, ctx: fabia });

        const run = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
          where: { id: runId },
        });
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });

        expect(run.status).toBe("queued");
        expect(post.latestDecisionRunId).toBe(runId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses edits to the agent's reply, even by the triggering member",
    Effect.fn(
      function* () {
        const { replyId } = yield* seedReply({
          authorId: CIRCLE_AGENT_ACTOR_ID,
          triggeredByMemberId: FABIA_MEMBER_ID,
        });

        const result = yield* runMutator(commentClientMutators.edit, {
          args: { id: replyId, content: validParagraphContent },
          ctx: fabia,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "You can only modify your own comments" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] comment.delete for member replies", () => {
  it.effect(
    "ignores triggeredByMemberId on a member-authored reply",
    Effect.fn(
      function* () {
        const { replyId } = yield* seedReply({
          authorId: FABIA_MEMBER_ID,
          triggeredByMemberId: AUSTIN_MEMBER_ID,
        });

        yield* demoteAustin();

        const result = yield* runMutator(commentClientMutators.delete, {
          args: { id: replyId },
          ctx: austin,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(notDeletable));
        expect(yield* replyExists(replyId)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "still lets the author delete their own reply",
    Effect.fn(
      function* () {
        const { replyId } = yield* seedReply({
          authorId: FABIA_MEMBER_ID,
          triggeredByMemberId: null,
        });

        const result = yield* runMutator(commentClientMutators.delete, {
          args: { id: replyId },
          ctx: fabia,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* replyExists(replyId)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
