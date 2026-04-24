// @ts-expect-error: vitest exists at runtime
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_AND_FABIA_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "@/__test__";
import { builder } from "@/zero/builder";
import { myPostSub, postReactions, topCommenters } from "@/zero/helpers";

describe("postReactions", () => {
  it.effect(
    "should include reaction chain: createdByTeamMember -> member -> user",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("teamId", "=", BRUNO_AND_FABIA_TEAM_ID)
            .related("reactions", postReactions)
            .limit(5),
        );

        const postWithReactions = result.find((p) => p.reactions && p.reactions.length > 0);
        expect(postWithReactions).toBeDefined();

        if (postWithReactions && postWithReactions.reactions.length > 0) {
          const [firstReaction] = postWithReactions.reactions;
          expect(firstReaction?.createdByTeamMember).toBeDefined();
          expect(firstReaction?.createdByTeamMember?.member).toBeDefined();
          expect(firstReaction?.createdByTeamMember?.member?.user).toBeDefined();
        }
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("topCommenters", () => {
  it.effect(
    "should load member → user chain ordered by rank",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Find a post in BRUNO_AND_FABIA_TEAM
        const post = yield* db.teamMessageBoardPost.findFirst({
          where: { teamId: BRUNO_AND_FABIA_TEAM_ID },
          select: { id: true },
        });

        expect(post).toBeDefined();

        // Insert top commenter rows
        yield* db.teamMessageBoardPostTopCommenter.createMany({
          data: [
            { id: createId(), postId: post!.id, memberId: BRUNO_MEMBER_ID, rank: 1 },
            { id: createId(), postId: post!.id, memberId: FABIA_MEMBER_ID, rank: 2 },
          ],
        });

        // Query via ZQL helper
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("id", "=", post!.id)
            .related("topCommenters", topCommenters)
            .one(),
        );

        expect(result).toBeDefined();
        expect(result!.topCommenters).toHaveLength(2);

        // Verify ordering by rank asc
        expect(result!.topCommenters[0]!.rank).toBe(1);
        expect(result!.topCommenters[1]!.rank).toBe(2);

        // Verify member → user chain is loaded
        const first = result!.topCommenters[0]!;
        expect(first.member).toBeDefined();
        expect(first.member!.user).toBeDefined();
        expect(first.member!.user!.firstName).toBeDefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should return empty array when no top commenters exist",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const post = yield* db.teamMessageBoardPost.findFirst({
          where: { teamId: BRUNO_AND_FABIA_TEAM_ID },
          select: { id: true },
        });

        expect(post).toBeDefined();

        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("id", "=", post!.id)
            .related("topCommenters", topCommenters)
            .one(),
        );

        expect(result).toBeDefined();
        expect(result!.topCommenters).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("myPostSub", () => {
  const brunoCtx = { memberId: BRUNO_MEMBER_ID };

  it.effect(
    "should return posts with subscription info",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("teamId", "=", FRENS_TEAM_ID)
            .related("subscribers", myPostSub(brunoCtx))
            .limit(1),
        );

        expect(result).toHaveLength(1);
        expect(result[0]).toHaveProperty("subscribers");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
