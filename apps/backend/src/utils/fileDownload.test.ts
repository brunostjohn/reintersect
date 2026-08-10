import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { createFileUpload, createServerTestLayer, testPostId } from "#__test__/index";
import { prepareFileDownload } from "#utils/fileDownload";

const createTestLayer = () =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

describe("prepareFileDownload", () => {
  it.effect(
    "returns a live file when the member can access its location",
    Effect.fn(function* () {
      const file = yield* createFileUpload({
        uploadLocation: "Post",
        locationId: testPostId(0),
      });

      const prepared = yield* prepareFileDownload({
        fileId: file.id,
        memberId: BRUNO_MEMBER_ID,
      });

      expect(prepared.id).toBe(file.id);
    }, Effect.provide(createTestLayer())),
  );

  it.effect(
    "rejects a file whose Post is deleted",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const postId = testPostId(0);
      const file = yield* createFileUpload({ uploadLocation: "Post", locationId: postId });

      yield* db.teamMessageBoardPost.delete({ where: { id: postId } });
      const error = yield* prepareFileDownload({
        fileId: file.id,
        memberId: BRUNO_MEMBER_ID,
      }).pipe(Effect.flip);

      expect(error._tag).toBe("NotFoundError");
    }, Effect.provide(createTestLayer())),
  );
});
