import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { Audience } from "#ai/tools/audience";
import { loadRequestImages, requestImageIds } from "./requestImages";

const image = (id: string) => ({ type: "image", attrs: { id, title: `${id}.png` } });

const REQUEST = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "What is wrong here?" }] },
    image("asset-1"),
    image("asset-2"),
    image("asset-1"),
    { type: "file", attrs: { id: "asset-file" } },
    image("asset-3"),
    image("asset-4"),
    image("asset-5"),
  ],
};

const AUDIENCE = Audience.Circle({
  circleId: "circle-1",
  allowedCircleIds: ["circle-1"],
  sourcePostId: "post-1",
  sourceReplyId: Option.none(),
});

const MEMBER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

describe("requestImageIds", () => {
  it("takes up to four distinct images and skips files", () => {
    expect(requestImageIds(REQUEST)).toEqual(["asset-1", "asset-2", "asset-3", "asset-4"]);
  });
});

describe("loadRequestImages", () => {
  it.effect("loads nothing when the model takes no images", () => {
    const findUnique = vi.fn(() => Effect.succeed(null));

    return Effect.gen(function* () {
      const images = yield* loadRequestImages({
        content: REQUEST,
        audience: AUDIENCE,
        member: MEMBER,
        acceptsImages: false,
      });

      expect(images).toEqual([]);
      expect(findUnique).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(PrismaService, { fileUpload: { findUnique } } as never),
          Layer.succeed(S3Service, {} as never),
        ),
      ),
    );
  });

  it.effect("skips an image the circle cannot see", () =>
    Effect.gen(function* () {
      const images = yield* loadRequestImages({
        content: REQUEST,
        audience: AUDIENCE,
        member: MEMBER,
        acceptsImages: true,
      });

      expect(images).toEqual([]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(PrismaService, {
            fileUpload: { findUnique: () => Effect.succeed(null) },
          } as never),
          Layer.succeed(S3Service, {} as never),
        ),
      ),
    ),
  );
});
