import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, TestClock } from "effect";
import { refreshSlackReferenceCards } from "#connect/slack/referenceRefresh";
import { mirrorToSlack, seedConnectedCircle } from "#testFixtures/connectedCircles";

const NOW = Date.UTC(2026, 9, 3, 12);
const HOUR = 3_600_000;
const POST_ID = "slack-refresh-post";
const REPLY_ID = "slack-refresh-reply";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const seedThread = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: doc("Queue stalls"),
      content: doc("The digest queue stalls."),
    },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: REPLY_ID,
      postId: POST_ID,
      authorId: BRUNO_MEMBER_ID,
      content: doc("Sharing the page."),
    },
  });

  return yield* seedConnectedCircle(ALL_HANDS_TEAM_ID);
});

const deliveries = Effect.flatMap(PrismaService, (db) =>
  db.connectDelivery.findMany({
    orderBy: { id: "asc" },
    select: {
      objectKind: true,
      op: true,
      sourcePeerId: true,
      sourceRootId: true,
      sourceRowId: true,
      state: true,
      targetPeerId: true,
    },
  }),
);

const refreshPost = refreshSlackReferenceCards({ commentId: null, postId: POST_ID });

describe("refreshSlackReferenceCards", () => {
  it.effect(
    "queues one update for a Slack message posted in the last day",
    () =>
      Effect.gen(function* () {
        const circle = yield* seedThread;

        yield* mirrorToSlack({ circle, postId: POST_ID, postedAt: new Date(NOW - 2 * HOUR) });

        expect(yield* refreshPost).toBe(1);
        expect(yield* deliveries).toStrictEqual([
          {
            objectKind: "post",
            op: "update",
            sourcePeerId: circle.hostPeerId,
            sourceRootId: POST_ID,
            sourceRowId: POST_ID,
            state: "pending",
            targetPeerId: circle.slackPeerId,
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "coalesces into the queued edit until the lane starts it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const circle = yield* seedThread;

        yield* mirrorToSlack({ circle, postId: POST_ID, postedAt: new Date(NOW - HOUR) });

        expect(yield* refreshPost).toBe(1);
        expect(yield* refreshPost).toBe(0);
        expect(yield* deliveries).toHaveLength(1);

        yield* db.connectDelivery.updateMany({ data: { attemptStartedAt: new Date(NOW) } });

        expect(yield* refreshPost).toBe(1);
        expect(yield* deliveries).toHaveLength(2);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "queues the reply itself under its conversation",
    () =>
      Effect.gen(function* () {
        const circle = yield* seedThread;

        yield* mirrorToSlack({
          circle,
          commentId: REPLY_ID,
          postId: POST_ID,
          postedAt: new Date(NOW - HOUR),
        });

        expect(yield* refreshSlackReferenceCards({ commentId: REPLY_ID, postId: POST_ID })).toBe(1);
        expect(yield* refreshPost).toBe(0);
        expect(yield* deliveries).toMatchObject([
          { objectKind: "reply", op: "update", sourceRowId: REPLY_ID, sourceRootId: POST_ID },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves messages older than a day, retracted messages and unmirrored ones alone",
    () =>
      Effect.gen(function* () {
        const circle = yield* seedThread;

        expect(yield* refreshPost).toBe(0);

        yield* mirrorToSlack({ circle, postId: POST_ID, postedAt: new Date(NOW - 25 * HOUR) });
        yield* mirrorToSlack({
          circle,
          commentId: REPLY_ID,
          postId: POST_ID,
          postedAt: new Date(NOW - HOUR),
          retracted: true,
        });

        expect(yield* refreshPost).toBe(0);
        expect(yield* refreshSlackReferenceCards({ commentId: REPLY_ID, postId: POST_ID })).toBe(0);
        expect(yield* deliveries).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
