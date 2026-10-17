import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { teamHead, teamHeadSelect, updateTeamHead } from "@reintersect/database/turnState";
import {
  buildSortPath,
  createUlid,
  decodeUlidTime,
  deterministicUlid,
} from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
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

const seedPost = Effect.fn("test.seedPost")(function* () {
  const db = yield* PrismaService;

  yield* ensureAgentActor();
  yield* updateTeamHead({ teamId: ALL_HANDS_TEAM_ID, data: { latestActivityId: null } });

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

interface SeedTopLevelReplyOptions {
  postId: string;
  createdAt: number;
  withEvent: boolean;
}

const seedTopLevelReply = Effect.fn("test.seedTopLevelReply")(function* ({
  postId,
  createdAt,
  withEvent,
}: SeedTopLevelReplyOptions) {
  const db = yield* PrismaService;
  const eventId = createUlid(createdAt);

  const reply = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId,
      authorId: FABIA_MEMBER_ID,
      content: validParagraphContent,
      createdAt: new Date(createdAt),
    },
  });

  if (withEvent) {
    yield* db.teamMessageBoardPostEvent.create({
      data: {
        id: eventId,
        kind: "reply",
        rootPostId: postId,
        sortPath: eventId,
        replyId: reply.id,
      },
    });
  }

  return { replyId: reply.id, eventId };
});

interface SeedChatMessageOptions {
  postId: string | null;
  teamId: string;
}

const seedChatMessage = Effect.fn("test.seedChatMessage")(function* ({
  postId,
  teamId,
}: SeedChatMessageOptions) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId,
      teamId,
      filing: postId === null ? "pending" : "explicit",
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
    },
  });

  return message.id;
});

interface ReplyArgsOptions {
  postId: string;
  repliesToId?: string;
  createdAt?: number;
}

const replyArgs = ({ postId, repliesToId, createdAt = Date.now() }: ReplyArgsOptions) => ({
  id: createId(),
  postId,
  repliesToId: repliesToId ?? null,
  content: validParagraphContent,
  createdAt,
  eventId: createUlid(createdAt),
});

const writtenReply = Effect.fn("test.writtenReply")(function* (replyId: string) {
  const db = yield* PrismaService;

  const comment = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
    where: { id: replyId },
  });
  const event = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({ where: { replyId } });
  const activity = yield* db.teamMessageBoardActivity.findUniqueOrThrow({
    where: { id: event.id },
  });

  return { comment, event, activity };
});

const postCounters = Effect.fn("test.postCounters")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
    where: { id: postId },
    select: { commentCount: true, eventCount: true },
  });
});

describe("[zero.client] circleAgent.postReply", () => {
  it.effect(
    "writes a top-level agent reply attributed to the triggering member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedPost();
        const args = replyArgs({ postId });

        const result = yield* runMutator(circleAgentMutators.postReply, { args, ctx: fabia }).pipe(
          Effect.exit,
        );
        const { comment, event, activity } = yield* writtenReply(args.id);
        const team = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(comment.authorId).toBe(CIRCLE_AGENT_ACTOR_ID);
        expect(comment.triggeredByMemberId).toBe(FABIA_MEMBER_ID);
        expect(comment.repliesToId).toBeNull();
        expect(event.parentId).toBeNull();
        expect(event.sortPath).toBe(event.id);
        expect(event.id.slice(10)).toBe(args.eventId.slice(10));
        expect(activity.actorId).toBe(CIRCLE_AGENT_ACTOR_ID);
        expect(team.latestActivityId).toBe(event.id);
        expect(yield* postCounters(postId)).toStrictEqual({ commentCount: 1, eventCount: 1 });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "gives the triggering member no follow or thread watermark row",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedPost();
        const args = replyArgs({ postId });

        yield* runMutator(circleAgentMutators.postReply, { args, ctx: fabia });

        const follows = yield* db.teamMessageBoardPostSubscriber.findMany({ where: { postId } });
        const watermarks = yield* db.teamMessageBoardPostCommentThreadSubscriber.findMany({
          where: { commentId: args.id },
        });

        expect(follows).toStrictEqual([]);
        expect(watermarks).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "nests the reply under a top-level reply's event",
    Effect.fn(
      function* () {
        const postId = yield* seedPost();
        const parent = yield* seedTopLevelReply({
          postId,
          createdAt: Date.now() - 1000,
          withEvent: true,
        });
        const args = replyArgs({ postId, repliesToId: parent.replyId });

        yield* runMutator(circleAgentMutators.postReply, { args, ctx: fabia });

        const { comment, event } = yield* writtenReply(args.id);

        expect(comment.repliesToId).toBe(parent.replyId);
        expect(event.parentId).toBe(parent.eventId);
        expect(event.sortPath).toBe(buildSortPath(parent.eventId, event.id));
        expect(yield* postCounters(postId)).toStrictEqual({ commentCount: 1, eventCount: 1 });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "anchors the reply inline to the message that asked, at the top level",
    Effect.fn(
      function* () {
        const postId = yield* seedPost();
        const askedId = yield* seedChatMessage({ postId, teamId: ALL_HANDS_TEAM_ID });
        const args = { ...replyArgs({ postId }), replyToMessageId: askedId };

        yield* runMutator(circleAgentMutators.postReply, { args, ctx: fabia });

        const { comment, event } = yield* writtenReply(args.id);

        expect(comment.replyToMessageId).toBe(askedId);
        expect(comment.repliesToId).toBeNull();
        expect(event.parentId).toBeNull();
        expect(event.sortPath).toBe(event.id);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses an inline target from another circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedPost();
        const elsewhereId = yield* seedChatMessage({ postId: null, teamId: FRENS_TEAM_ID });
        const args = { ...replyArgs({ postId }), replyToMessageId: elsewhereId };

        const result = yield* runMutator(circleAgentMutators.postReply, {
          args,
          ctx: fabia,
        }).pipe(Effect.exit);
        const comment = yield* db.teamMessageBoardPostComment.findUnique({
          where: { id: args.id },
        });

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(comment).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "mints a missing parent event and counts it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedPost();
        const parentCreatedAt = Date.now() - 1000;
        const parent = yield* seedTopLevelReply({
          postId,
          createdAt: parentCreatedAt,
          withEvent: false,
        });
        const args = replyArgs({ postId, repliesToId: parent.replyId });

        yield* runMutator(circleAgentMutators.postReply, { args, ctx: fabia });

        const mintedParentId = deterministicUlid(parentCreatedAt, parent.replyId);
        const mintedParent = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { replyId: parent.replyId },
        });
        const { event } = yield* writtenReply(args.id);

        expect(mintedParent.id).toBe(mintedParentId);
        expect(event.parentId).toBe(mintedParentId);
        expect(event.sortPath).toBe(buildSortPath(mintedParentId, event.id));
        expect(yield* postCounters(postId)).toStrictEqual({ commentCount: 1, eventCount: 2 });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "sorts after a newer event in the conversation",
    Effect.fn(
      function* () {
        const postId = yield* seedPost();
        const newerAt = Date.now() + 60_000;
        const newer = yield* seedTopLevelReply({ postId, createdAt: newerAt, withEvent: true });
        const args = replyArgs({ postId });

        yield* runMutator(circleAgentMutators.postReply, { args, ctx: fabia });

        const { comment, event, activity } = yield* writtenReply(args.id);

        expect(decodeUlidTime(event.id)).toBe(newerAt + 1);
        expect(event.id > newer.eventId).toBe(true);
        expect(event.id.slice(10)).toBe(args.eventId.slice(10));
        expect(comment.createdAt.getTime()).toBe(newerAt + 1);
        expect(activity.createdAt.getTime()).toBe(newerAt + 1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "sorts after newer circle activity",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedPost();
        const circleActivityAt = Date.now() + 120_000;
        const circleActivityId = createUlid(circleActivityAt);

        yield* updateTeamHead({
          teamId: ALL_HANDS_TEAM_ID,
          data: { latestActivityId: circleActivityId },
        });

        const args = replyArgs({ postId });

        yield* runMutator(circleAgentMutators.postReply, { args, ctx: fabia });

        const { event } = yield* writtenReply(args.id);
        const team = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );

        expect(decodeUlidTime(event.id)).toBe(circleActivityAt + 1);
        expect(team.latestActivityId).toBe(event.id);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "does nothing when the reply id already exists",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedPost();
        const args = replyArgs({ postId });

        yield* runMutator(circleAgentMutators.postReply, { args, ctx: fabia });

        const repeated = yield* runMutator(circleAgentMutators.postReply, {
          args: { ...args, eventId: createUlid(args.createdAt + 5) },
          ctx: fabia,
        }).pipe(Effect.exit);
        const events = yield* db.teamMessageBoardPostEvent.findMany({
          where: { rootPostId: postId },
        });

        expect(repeated).toStrictEqual(Exit.succeed(undefined));
        expect(events).toHaveLength(1);
        expect(yield* postCounters(postId)).toStrictEqual({ commentCount: 1, eventCount: 1 });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses when the triggering member has lost access to the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedPost();
        const args = replyArgs({ postId });

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { disabled: true },
        });

        const result = yield* runMutator(circleAgentMutators.postReply, {
          args,
          ctx: fabia,
        }).pipe(Effect.exit);
        const comment = yield* db.teamMessageBoardPostComment.findUnique({
          where: { id: args.id },
        });

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(comment).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleAgent.startDecision", () => {
  it.effect(
    "starts a decision run requested by the triggering member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const decisionRunId = createId();

        const result = yield* runMutator(circleAgentMutators.startDecision, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId,
            resultDecisionId: createId(),
          },
          ctx: fabia,
        }).pipe(Effect.exit);
        const run = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
          where: { id: decisionRunId },
        });
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(run.requestedByMemberId).toBe(FABIA_MEMBER_ID);
        expect(run.status).toBe("queued");
        expect(post.latestDecisionRunId).toBe(decisionRunId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "reuses the conversation's active decision run",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const activeRunId = createId();
        const decisionRunId = createId();

        yield* db.teamMessageBoardPostDecisionRun.create({
          data: { id: activeRunId, postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, status: "queued" },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
          data: { latestDecisionRunId: activeRunId },
        });

        yield* runMutator(circleAgentMutators.startDecision, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId,
            resultDecisionId: createId(),
          },
          ctx: fabia,
        });

        const created = yield* db.teamMessageBoardPostDecisionRun.findUnique({
          where: { id: decisionRunId },
        });
        const activeRun = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
          where: { id: activeRunId },
        });
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });

        expect(created).toBeNull();
        expect(activeRun.status).toBe("queued");
        expect(post.latestDecisionRunId).toBe(activeRunId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "reuses the run on a repeated decision run id",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const args = {
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          decisionRunId: createId(),
          resultDecisionId: createId(),
        };

        yield* runMutator(circleAgentMutators.startDecision, { args, ctx: fabia });

        const repeated = yield* runMutator(circleAgentMutators.startDecision, {
          args,
          ctx: fabia,
        }).pipe(Effect.exit);
        const run = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
          where: { id: args.decisionRunId },
        });

        expect(repeated).toStrictEqual(Exit.succeed(undefined));
        expect(run.status).toBe("queued");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
