import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  BRUNO_USER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  SANDBOX_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  runZQL,
  seedDecision,
} from "#__test__/index";
import { decisionQueries } from "#queries/decisions";

const searchDecisionIds = (ctx: typeof brunoContext, search: string, limit?: number) =>
  runZQL(decisionQueries.searchTitles.fn({ args: { search, limit }, ctx })).pipe(
    Effect.map((rows) => rows.map(({ id }) => id)),
  );

const layer = () => createAllDbsLayer({ seed: true });

describe("decisions.searchTitles", () => {
  it.effect(
    "matches title or summary case-insensitively with the current post and circle",
    Effect.fn(function* () {
      const titleMatchId = yield* seedDecision({
        postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        titleText: "Freeze Zqx copy a day earlier",
        summaryText: "Release checklist change",
        createdAt: new Date("2200-01-01T00:00:00.000Z"),
      });
      const summaryMatchId = yield* seedDecision({
        postId: testPostId(0),
        titleText: "Adopt staged rollouts",
        summaryText: "Every zqx release ships in stages",
        createdAt: new Date("2200-01-02T00:00:00.000Z"),
      });

      const rows = yield* runZQL(
        decisionQueries.searchTitles.fn({ args: { search: "ZQX" }, ctx: brunoContext }),
      );

      expect(rows.map(({ id }) => id)).toEqual([summaryMatchId, titleMatchId]);
      expect(rows[1]?.currentForPost?.id).toBe(ALL_HANDS_LAUNCH_RETRO_POST_ID);
      expect(rows[1]?.currentForPost?.team?.slug).toBe("all-hands");
    }, Effect.provide(layer())),
  );

  it.effect(
    "excludes decisions that are no longer current for their post",
    Effect.fn(function* () {
      const replacedId = yield* seedDecision({
        postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        titleText: "Zqw original call",
        summaryText: "First version",
        createdAt: new Date("2200-01-01T00:00:00.000Z"),
      });
      const currentId = yield* seedDecision({
        postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        titleText: "Zqw revised call",
        summaryText: "Second version",
        createdAt: new Date("2200-01-02T00:00:00.000Z"),
      });

      const ids = yield* searchDecisionIds(brunoContext, "zqw");

      expect(ids).toEqual([currentId]);
      expect(ids).not.toContain(replacedId);
    }, Effect.provide(layer())),
  );

  it.effect(
    "scopes results to circles the member belongs to in the current workspace",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const sandboxMember = yield* db.member.findFirstOrThrow({
        where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
      });
      const privateId = yield* seedDecision({
        postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
        titleText: "Zqy private cohort call",
        summaryText: "Fabia only",
        createdAt: new Date("2200-01-01T00:00:00.000Z"),
      });

      expect(yield* searchDecisionIds(fabiaContext, "zqy")).toEqual([privateId]);
      expect(yield* searchDecisionIds(brunoContext, "zqy")).toHaveLength(0);
      expect(
        yield* searchDecisionIds(
          { memberId: sandboxMember.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
          "zqy",
        ),
      ).toHaveLength(0);
    }, Effect.provide(layer())),
  );

  it.effect(
    "escapes wildcards and honours the limit",
    Effect.fn(function* () {
      const percentId = yield* seedDecision({
        postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        titleText: "Zqz ship at 100%",
        summaryText: "Percent",
        createdAt: new Date("2200-01-01T00:00:00.000Z"),
      });
      const plainId = yield* seedDecision({
        postId: testPostId(0),
        titleText: "Zqz ship at 1000",
        summaryText: "Plain",
        createdAt: new Date("2200-01-02T00:00:00.000Z"),
      });

      expect(yield* searchDecisionIds(brunoContext, "100%")).toEqual([percentId]);
      expect(yield* searchDecisionIds(brunoContext, "zqz", 1)).toEqual([plainId]);
    }, Effect.provide(layer())),
  );
});
