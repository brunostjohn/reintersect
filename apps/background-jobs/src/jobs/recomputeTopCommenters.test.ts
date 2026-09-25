import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  appStreamActorId,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  seedAppConversation,
  seedAppStream,
  validParagraphContent,
} from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { RecomputeTopCommenters } from "#jobs/recomputeTopCommenters";

describe("RecomputeTopCommenters", () => {
  it.effect(
    "ranks only member repliers so app replies never become top commenters",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const appStreamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId,
          lastAppActivityAt: new Date("2026-09-13T09:00:00.000Z"),
        });

        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            ...Array.makeBy(3, (index) => ({
              id: `top-commenters-app-${index}`,
              authorId: appStreamActorId(appStreamId),
              content: validParagraphContent,
              postId,
            })),
            {
              id: "top-commenters-member",
              authorId: FABIA_MEMBER_ID,
              content: validParagraphContent,
              postId,
            },
          ],
        });

        yield* RecomputeTopCommenters.run({ postId }, Option.none());

        const topCommenters = yield* db.teamMessageBoardPostTopCommenter.findMany({
          where: { postId },
          select: { memberId: true, rank: true },
        });

        expect(topCommenters).toEqual([{ memberId: FABIA_MEMBER_ID, rank: 1 }]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
