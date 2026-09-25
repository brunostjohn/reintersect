import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FRENS_TEAM_ID,
  PrismaService,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  runZQL,
  validParagraphContent,
} from "#__test__/index";
import { postQueries } from "#queries/posts";

interface SeedTitledPostOptions {
  aiGeneratedTitle: string;
  createdAt: Date;
  teamId?: string;
}

const seedTitledPost = Effect.fn("test.seedTitledPost")(function* ({
  aiGeneratedTitle,
  createdAt,
  teamId = FRENS_TEAM_ID,
}: SeedTitledPostOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.teamMessageBoardPost.create({
    data: {
      id,
      title: validParagraphContent,
      content: validParagraphContent,
      aiGeneratedTitle,
      teamId,
      authorId: BRUNO_MEMBER_ID,
      createdAt,
    },
  });

  return id;
});

const searchPostIds = (ctx: typeof brunoContext, search: string, limit?: number) =>
  runZQL(postQueries.searchTitles.fn({ args: { search, limit }, ctx })).pipe(
    Effect.map((rows) => rows.map(({ id }) => id)),
  );

const layer = () => createAllDbsLayer({ seed: true });

describe("posts.searchTitles", () => {
  it.effect(
    "matches titles case-insensitively with team and author relations",
    Effect.fn(function* () {
      const rows = yield* runZQL(
        postQueries.searchTitles.fn({ args: { search: "LAUNCH RETRO" }, ctx: brunoContext }),
      );

      expect(rows.map(({ id }) => id)).toEqual([ALL_HANDS_LAUNCH_RETRO_POST_ID]);
      expect(rows[0]?.team?.slug).toBe("all-hands");
      expect(rows[0]?.author?.member?.user?.firstName).toBe("Fabia");
    }, Effect.provide(layer())),
  );

  it.effect(
    "only returns posts from circles the member belongs to in the current workspace",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const sandboxMember = yield* db.member.findFirstOrThrow({
        where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
      });

      const brunoIds = yield* searchPostIds(brunoContext, "launch");
      const fabiaIds = yield* searchPostIds(fabiaContext, "launch");
      const sandboxIds = yield* searchPostIds(
        { memberId: sandboxMember.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        "launch",
      );
      const austinOnlyIds = yield* searchPostIds(brunoContext, "Meilisearch reindex");

      expect(brunoIds).toContain(ALL_HANDS_LAUNCH_RETRO_POST_ID);
      expect(brunoIds).not.toContain(FABIA_ONLY_MENTION_VISUAL_POST_ID);
      expect(fabiaIds).toEqual(
        expect.arrayContaining([ALL_HANDS_LAUNCH_RETRO_POST_ID, FABIA_ONLY_MENTION_VISUAL_POST_ID]),
      );
      expect(sandboxIds).toHaveLength(0);
      expect(austinOnlyIds).toHaveLength(0);
    }, Effect.provide(layer())),
  );

  it.effect(
    "treats percent and underscore as literal characters",
    Effect.fn(function* () {
      const percentId = yield* seedTitledPost({
        aiGeneratedTitle: "Zqx 100% rollout",
        createdAt: new Date("2200-01-01T00:00:00.000Z"),
      });
      const plainId = yield* seedTitledPost({
        aiGeneratedTitle: "Zqx 100 rollout",
        createdAt: new Date("2200-01-02T00:00:00.000Z"),
      });
      const underscoreId = yield* seedTitledPost({
        aiGeneratedTitle: "Zqx snake_case notes",
        createdAt: new Date("2200-01-03T00:00:00.000Z"),
      });
      const lookalikeId = yield* seedTitledPost({
        aiGeneratedTitle: "Zqx snakeXcase notes",
        createdAt: new Date("2200-01-04T00:00:00.000Z"),
      });

      expect(yield* searchPostIds(brunoContext, "100%")).toEqual([percentId]);
      expect(yield* searchPostIds(brunoContext, "snake_case")).toEqual([underscoreId]);
      expect(yield* searchPostIds(brunoContext, "zqx")).toEqual([
        lookalikeId,
        underscoreId,
        plainId,
        percentId,
      ]);
    }, Effect.provide(layer())),
  );

  it.effect(
    "orders newest first and honours the limit",
    Effect.fn(function* () {
      const olderId = yield* seedTitledPost({
        aiGeneratedTitle: "Zqv planning older",
        createdAt: new Date("2200-02-01T00:00:00.000Z"),
      });
      const newerId = yield* seedTitledPost({
        aiGeneratedTitle: "Zqv planning newer",
        createdAt: new Date("2200-02-02T00:00:00.000Z"),
      });
      yield* seedTitledPost({
        aiGeneratedTitle: "Zqv planning hidden",
        createdAt: new Date("2200-02-03T00:00:00.000Z"),
        teamId: AUSTIN_TEAM_ID,
      });

      expect(yield* searchPostIds(brunoContext, "zqv planning")).toEqual([newerId, olderId]);
      expect(yield* searchPostIds(brunoContext, "zqv planning", 1)).toEqual([newerId]);
    }, Effect.provide(layer())),
  );

  it("rejects blank, untrimmed, and oversized terms", () => {
    const validate = (search: string) =>
      postQueries.searchTitles.validator?.["~standard"].validate({ search });

    expect(validate("")).toEqual(expect.objectContaining({ issues: expect.any(Array) }));
    expect(validate(" launch")).toEqual(expect.objectContaining({ issues: expect.any(Array) }));
    expect(validate("x".repeat(101))).toEqual(
      expect.objectContaining({ issues: expect.any(Array) }),
    );
  });
});
