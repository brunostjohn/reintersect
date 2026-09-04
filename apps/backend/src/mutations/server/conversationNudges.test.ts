import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { conversationNudgeServerMutators } from "#mutations/server/conversationNudges";

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const PAST_DISMISSED_AT = 1_753_996_800_000;
const ONE_DAY_MS = 86_400_000;

describe("[zero.server] conversationNudges.dismiss", () => {
  it.effect(
    "records the dismissal for the calling member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(conversationNudgeServerMutators.dismiss, {
          args: {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            nudge: "decide",
            dismissedAt: PAST_DISMISSED_AT,
          },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.memberConversationNudgeDismissal.findMany({
            where: { memberId: BRUNO_MEMBER_ID },
            select: { postId: true, nudge: true, dismissedAt: true },
          }),
        ).toEqual([
          {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            nudge: "decide",
            dismissedAt: new Date(PAST_DISMISSED_AT),
          },
        ]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "updates dismissedAt on a repeated dismissal and clamps the future to the server clock",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(conversationNudgeServerMutators.dismiss, {
          args: {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            nudge: "decide",
            dismissedAt: PAST_DISMISSED_AT,
          },
          ctx: BRUNO_CTX,
        });

        const beforeMutation = Date.now();

        yield* runMutator(conversationNudgeServerMutators.dismiss, {
          args: {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            nudge: "decide",
            dismissedAt: beforeMutation + ONE_DAY_MS,
          },
          ctx: BRUNO_CTX,
        });

        const rows = yield* db.memberConversationNudgeDismissal.findMany({
          where: { memberId: BRUNO_MEMBER_ID },
        });

        expect(rows).toHaveLength(1);
        expect(rows[0]?.dismissedAt.getTime()).toBeGreaterThanOrEqual(beforeMutation);
        expect(rows[0]?.dismissedAt.getTime()).toBeLessThanOrEqual(Date.now());
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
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
        const result = yield* runMutator(conversationNudgeServerMutators.dismiss, {
          args: {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            nudge: "decide",
            dismissedAt: PAST_DISMISSED_AT,
          },
          ctx: { memberId: sandboxMember.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* db.memberConversationNudgeDismissal.findMany({})).toStrictEqual([]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
