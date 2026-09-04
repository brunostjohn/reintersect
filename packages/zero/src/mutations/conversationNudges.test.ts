import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { conversationNudgeClientMutators } from "#mutations/conversationNudges";

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const DISMISSED_AT = 1_753_996_800_000;

const dismiss = (
  args: Parameters<typeof conversationNudgeClientMutators.dismiss.fn>[0]["args"],
  ctx = BRUNO_CTX,
) => runMutator(conversationNudgeClientMutators.dismiss, { args, ctx }).pipe(Effect.exit);

const brunoDismissals = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.memberConversationNudgeDismissal.findMany({
    where: { memberId: BRUNO_MEMBER_ID },
    orderBy: { nudge: "asc" },
  });
});

describe("[zero.client] conversationNudges.dismiss", () => {
  it.effect(
    "records one dismissal per nudge on an accessible post",
    Effect.fn(
      function* () {
        expect(
          yield* dismiss({
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            nudge: "decide",
            dismissedAt: DISMISSED_AT,
          }),
        ).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* dismiss({
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            nudge: "execute",
            dismissedAt: DISMISSED_AT,
          }),
        ).toStrictEqual(Exit.succeed(undefined));

        const rows = yield* brunoDismissals;

        expect(rows.map(({ nudge }) => nudge)).toStrictEqual(["decide", "execute"]);
        expect(rows.every(({ postId }) => postId === ALL_HANDS_DISCUSSION_POST_ID)).toBe(true);
        expect(rows[0]?.dismissedAt.getTime()).toBe(DISMISSED_AT);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "updates dismissedAt instead of inserting a second row for the same nudge",
    Effect.fn(
      function* () {
        const later = DISMISSED_AT + 60_000;

        yield* dismiss({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          nudge: "decide",
          dismissedAt: DISMISSED_AT,
        });

        expect(
          yield* dismiss({
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            nudge: "decide",
            dismissedAt: later,
          }),
        ).toStrictEqual(Exit.succeed(undefined));

        const rows = yield* brunoDismissals;

        expect(rows).toHaveLength(1);
        expect(rows[0]?.dismissedAt.getTime()).toBe(later);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects a post in a circle the member cannot access",
    Effect.fn(
      function* () {
        const result = yield* dismiss({
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          nudge: "decide",
          dismissedAt: DISMISSED_AT,
        });

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* brunoDismissals).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects a member of another workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });
        const result = yield* dismiss(
          {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            nudge: "decide",
            dismissedAt: DISMISSED_AT,
          },
          { memberId: sandboxMember.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        );

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* db.memberConversationNudgeDismissal.findMany({})).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
