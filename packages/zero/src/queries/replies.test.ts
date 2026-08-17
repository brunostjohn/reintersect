import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { repliesQueries } from "#queries/replies";

interface PresenceContext {
  memberId: string;
  orgId: string;
  userId: string;
}

const queryPresence = (ctx: PresenceContext, id: string) =>
  runZQL(repliesQueries.replyPresenceById.fn({ args: { id }, ctx }));

describe("replies.replyPresenceById", () => {
  it.effect(
    "resolves the row for an accessible member and hides it otherwise",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const brunoContext = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };
        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });
        const sandboxContext = {
          memberId: sandboxMember.id,
          orgId: SANDBOX_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        const visible = yield* queryPresence(brunoContext, ALL_HANDS_MENTION_VISUAL_COMMENT_ID);
        const foreign = yield* queryPresence(sandboxContext, ALL_HANDS_MENTION_VISUAL_COMMENT_ID);
        const missing = yield* queryPresence(brunoContext, "missing-comment");

        expect(visible?.id).toBe(ALL_HANDS_MENTION_VISUAL_COMMENT_ID);
        expect(foreign).toBeUndefined();
        expect(missing).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
