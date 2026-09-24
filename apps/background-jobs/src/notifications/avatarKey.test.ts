import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { notificationAvatarKey } from "#notifications/avatarKey";

const TRANSFORMED_AT = new Date("2026-09-24T12:00:00.000Z");

const withStage = (stage: string) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["APP_STAGE", stage]])));

describe("notificationAvatarKey", () => {
  it.effect("points a stamped stored key at its 128px webp variant", () =>
    Effect.gen(function* () {
      expect(
        yield* notificationAvatarKey({
          image: "avatars/ada.png",
          imageTransformedAt: TRANSFORMED_AT,
        }),
      ).toBe("avatars/ada.png__v/w128.webp");
    }),
  );

  it.effect("strips a known CDN prefix before deriving the variant key", () =>
    Effect.gen(function* () {
      expect(
        yield* notificationAvatarKey({
          image: "https://staging.apollo.cdn-internal.corp.reintersect.com/avatars/ada.png",
          imageTransformedAt: TRANSFORMED_AT,
        }),
      ).toBe("avatars/ada.png__v/w128.webp");
    }).pipe(withStage("staging")),
  );

  it.effect("keeps the original key when the image has not been transformed", () =>
    Effect.gen(function* () {
      expect(
        yield* notificationAvatarKey({ image: "avatars/ada.png", imageTransformedAt: null }),
      ).toBe("avatars/ada.png");
    }),
  );

  it.effect("returns an external URL unchanged", () =>
    Effect.gen(function* () {
      const image = "https://lh3.googleusercontent.com/a/ada";

      expect(yield* notificationAvatarKey({ image, imageTransformedAt: TRANSFORMED_AT })).toBe(
        image,
      );
    }),
  );

  it.effect("keeps a missing image missing", () =>
    Effect.gen(function* () {
      expect(
        yield* notificationAvatarKey({ image: null, imageTransformedAt: TRANSFORMED_AT }),
      ).toBeNull();
    }),
  );
});
