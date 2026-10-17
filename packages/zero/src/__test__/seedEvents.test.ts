import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import {
  postCounts,
  postCountsSelect,
  teamHead,
  teamHeadSelect,
} from "@reintersect/database/turnState";
import { buildSortPath } from "@reintersect/database/ulid";
import { Effect } from "effect";
import { createAllDbsLayer } from "#__test__/index";

describe("[zero] seeded event rows", () => {
  it.effect(
    "every seeded comment has an event and counters match row truth",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const commentCount = yield* db.teamMessageBoardPostComment.count({
          where: { postId: ALL_HANDS_DISCUSSION_POST_ID },
        });
        const eventCount = yield* db.teamMessageBoardPostEvent.count({
          where: { rootPostId: ALL_HANDS_DISCUSSION_POST_ID, replyId: { not: null } },
        });
        expect(commentCount).toBeGreaterThan(0);
        expect(eventCount).toBe(commentCount);

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_DISCUSSION_POST_ID },
          select: postCountsSelect,
        });
        expect(post.counts).not.toBeNull();
        expect(postCounts(post).eventCount).toBe(commentCount);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "subreply events extend their parent's sortPath",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const childEvents = yield* db.teamMessageBoardPostEvent.findMany({
          where: { rootPostId: ALL_HANDS_DISCUSSION_POST_ID, parentId: { not: null } },
          select: { id: true, sortPath: true, parent: { select: { sortPath: true } } },
          take: 25,
        });
        expect(childEvents.length).toBeGreaterThan(0);

        for (const event of childEvents) {
          expect(event.parent).not.toBeNull();
          expect(event.sortPath).toBe(buildSortPath(event.parent?.sortPath ?? null, event.id));
        }
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "team feed events cover every seeded post and team counters agree",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const postCount = yield* db.teamMessageBoardPost.count({
          where: { teamId: ALL_HANDS_TEAM_ID },
        });
        const feedEventCount = yield* db.teamMessageBoardEvent.count({
          where: { teamId: ALL_HANDS_TEAM_ID },
        });
        expect(feedEventCount).toBe(postCount);

        const team = yield* db.team.findUniqueOrThrow({
          where: { id: ALL_HANDS_TEAM_ID },
          select: teamHeadSelect,
        });
        expect(team.head).not.toBeNull();
        expect(teamHead(team).postCount).toBe(postCount);
        expect(teamHead(team).eventCount).toBe(postCount);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
