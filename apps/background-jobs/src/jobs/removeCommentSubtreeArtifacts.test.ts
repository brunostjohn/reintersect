import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer, RedisTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { NotificationKeys } from "#notifications/utils";
import { removeCommentSubtreeArtifacts } from "./removeCommentSubtreeArtifacts";

vi.mock("#activity/settleRows", async (importOriginal) =>
  (await import("#testFixtures/activitySignals")).withoutActivitySignals(await importOriginal()),
);
vi.mock("#activity/deleteKeySettlements", async (importOriginal) =>
  (await import("#testFixtures/activitySignals")).withoutActivitySignals(await importOriginal()),
);

const notificationFindMany = vi.fn(() => Effect.succeed([]));

const PrismaLayer = Layer.succeed(PrismaService, {
  notification: {
    findMany: notificationFindMany,
  },
} as never);

describe("removeCommentSubtreeArtifacts", () => {
  it.effect("removes the root and every captured descendant in one search task", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* removeCommentSubtreeArtifacts({
        commentIds: ["parent-comment", "child-comment"],
      });

      expect((yield* meilisearch.getComments).deleted).toEqual(["parent-comment", "child-comment"]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0]);
      expect(notificationFindMany).toHaveBeenCalledWith({
        where: {
          deleteKeys: {
            hasSome: [
              NotificationKeys.reply("parent-comment"),
              NotificationKeys.reply("child-comment"),
            ],
          },
        },
        select: {
          id: true,
          memberId: true,
          member: {
            select: {
              userId: true,
            },
          },
        },
      });
    }).pipe(Effect.provide(Layer.mergeAll(PrismaLayer, MeilisearchTestLayer, RedisTestLayer))),
  );
});
