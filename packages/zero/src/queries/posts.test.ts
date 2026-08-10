import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { postQueries } from "#queries/posts";

interface RecentPostsContext {
  memberId: string;
  orgId: string;
  userId: string;
}

const queryRecentPosts = (ctx: RecentPostsContext, postIds: readonly string[]) =>
  runZQL(postQueries.recent.fn({ args: { postIds }, ctx }));

describe("posts.recent", () => {
  it("rejects an empty post ID list", () => {
    expect(postQueries.recent.validator?.["~standard"].validate({ postIds: [] })).toEqual(
      expect.objectContaining({ issues: expect.any(Array) }),
    );
  });

  it.effect(
    "returns requested posts only while the member retains circle access",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const requestedPostIds = [
          ALL_HANDS_LAUNCH_RETRO_POST_ID,
          FABIA_ONLY_MENTION_VISUAL_POST_ID,
          testPostId(0),
          "missing-post",
        ];
        const brunoContext = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };
        const fabiaContext = {
          memberId: FABIA_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: FABIA_USER_ID,
        };
        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });
        const sandboxContext = {
          memberId: sandboxMember.id,
          orgId: SANDBOX_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        const brunoPosts = yield* queryRecentPosts(brunoContext, requestedPostIds);
        const fabiaPosts = yield* queryRecentPosts(fabiaContext, requestedPostIds);
        const sandboxPosts = yield* queryRecentPosts(sandboxContext, requestedPostIds);

        expect(brunoPosts.map(({ id }) => id).sort()).toEqual(
          [ALL_HANDS_LAUNCH_RETRO_POST_ID, testPostId(0)].sort(),
        );
        expect(fabiaPosts.map(({ id }) => id).sort()).toEqual(
          [ALL_HANDS_LAUNCH_RETRO_POST_ID, FABIA_ONLY_MENTION_VISUAL_POST_ID].sort(),
        );
        expect(brunoPosts.every(({ team }) => team !== undefined)).toBe(true);
        expect(sandboxPosts).toHaveLength(0);

        yield* db.teamMember.update({
          where: {
            teamId_memberId: { teamId: "cmdofvr28000rslkayemretc8", memberId: BRUNO_MEMBER_ID },
          },
          data: { disabled: true },
        });

        const postsAfterCircleAccessRemoval = yield* queryRecentPosts(
          brunoContext,
          requestedPostIds,
        );

        expect(postsAfterCircleAccessRemoval.map(({ id }) => id)).toEqual([
          ALL_HANDS_LAUNCH_RETRO_POST_ID,
        ]);

        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { deactivated: true },
        });

        const postsAfterDeactivation = yield* queryRecentPosts(brunoContext, requestedPostIds);

        expect(postsAfterDeactivation).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
