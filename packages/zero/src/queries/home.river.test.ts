import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { Array, Effect } from "effect";
import { brunoContext, createAllDbsLayer, runZQL } from "#__test__/index";
import { homeQueries } from "#queries/home";

const SINCE = Date.UTC(2031, 0, 11, 2);

const UNTIL = SINCE + 60 * 60_000;

interface SeedRowOptions {
  readonly postId: string;
  readonly lastEventAt: number;
  readonly unread?: boolean;
  readonly hasOpenRequest?: boolean;
  readonly deletedAt?: Date | null;
}

const seedRow = Effect.fn("test.seedRow")(function* ({
  postId,
  lastEventAt,
  unread = true,
  hasOpenRequest = false,
  deletedAt = null,
}: SeedRowOptions) {
  const db = yield* PrismaService;

  yield* db.activityItem.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      subjectKey: activitySubjectKey("conversation", postId),
      subjectKind: "conversation",
      subjectId: postId,
      tier: hasOpenRequest ? "needsYou" : "worthKnowing",
      reason: "inConversation",
      reasonAt: new Date(lastEventAt),
      lastEventAt: new Date(lastEventAt),
      unread,
      hasOpenRequest,
      deletedAt,
    },
  });
});

describe("[zero.query] home.riverItems", () => {
  it.effect(
    "keeps unread rows with activity since the window opened, even when it continues during the visit",
    () =>
      Effect.gen(function* () {
        yield* seedRow({ postId: "in-window", lastEventAt: SINCE + 60_000 });
        yield* seedRow({ postId: "read", lastEventAt: SINCE + 60_000, unread: false });
        yield* seedRow({ postId: "continued-during-visit", lastEventAt: UNTIL + 60_000 });
        yield* seedRow({ postId: "before-window", lastEventAt: SINCE - 60_000 });
        yield* seedRow({
          postId: "asks-something",
          lastEventAt: SINCE + 60_000,
          hasOpenRequest: true,
        });
        yield* seedRow({
          postId: "deleted",
          lastEventAt: SINCE + 60_000,
          deletedAt: new Date(SINCE + 120_000),
        });

        const rows = yield* runZQL(
          homeQueries.riverItems.fn({ args: { since: SINCE, until: UNTIL }, ctx: brunoContext }),
        );

        expect(Array.map(rows, ({ subjectId }) => subjectId)).toEqual([
          "continued-during-visit",
          "in-window",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
