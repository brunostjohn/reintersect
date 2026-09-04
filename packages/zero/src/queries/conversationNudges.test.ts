import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_TYPOGRAPHY_POST_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { conversationNudgeQueries } from "#queries/conversationNudges";

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

interface DismissalSeed {
  readonly memberId?: string;
  readonly postId?: string;
  readonly nudge: "decide" | "execute";
}

const seedDismissal = Effect.fn("test.seedDismissal")(function* ({
  memberId = BRUNO_MEMBER_ID,
  postId = ALL_HANDS_DISCUSSION_POST_ID,
  nudge,
}: DismissalSeed) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberConversationNudgeDismissal.create({ data: { id, memberId, postId, nudge } });

  return id;
});

const dismissalsForPost = (postId: string) =>
  runZQL(conversationNudgeQueries.dismissalsForPost.fn({ args: { postId }, ctx: BRUNO_CTX }));

describe("conversationNudges.dismissalsForPost", () => {
  it.effect(
    "returns the member's own dismissals for the post",
    () =>
      Effect.gen(function* () {
        const decideId = yield* seedDismissal({ nudge: "decide" });
        const executeId = yield* seedDismissal({ nudge: "execute" });

        const rows = yield* dismissalsForPost(ALL_HANDS_DISCUSSION_POST_ID);

        expect(rows.map(({ id }) => id).sort()).toStrictEqual([decideId, executeId].sort());
        expect(rows.map(({ nudge }) => nudge).sort()).toStrictEqual(["decide", "execute"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes another member's dismissal on the same post",
    () =>
      Effect.gen(function* () {
        const ownId = yield* seedDismissal({ nudge: "decide" });
        yield* seedDismissal({ memberId: AUSTIN_MEMBER_ID, nudge: "execute" });

        const rows = yield* dismissalsForPost(ALL_HANDS_DISCUSSION_POST_ID);

        expect(rows.map(({ id }) => id)).toStrictEqual([ownId]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes the member's dismissal on another post",
    () =>
      Effect.gen(function* () {
        const ownId = yield* seedDismissal({ nudge: "decide" });
        yield* seedDismissal({ postId: AUSTIN_TYPOGRAPHY_POST_ID, nudge: "decide" });

        const rows = yield* dismissalsForPost(ALL_HANDS_DISCUSSION_POST_ID);

        expect(rows.map(({ id }) => id)).toStrictEqual([ownId]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
