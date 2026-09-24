import { entityVariantKey, stripKnownCdnPrefixes } from "@reintersect/effect/imageVariants";
import { Effect, Option, pipe } from "effect";
import { knownCdnPrefixes } from "#assets/cdnPrefixes";

const NOTIFICATION_AVATAR_WIDTH = 128;

export interface NotificationAvatarKeyOptions {
  readonly image: string | null;
  readonly imageTransformedAt: Date | null;
}

export const notificationAvatarKey = Effect.fn("notifications.avatarKey")(function* ({
  image,
  imageTransformedAt,
}: NotificationAvatarKeyOptions) {
  const cdnPrefixes = yield* knownCdnPrefixes;

  return pipe(
    Option.fromNullable(imageTransformedAt),
    Option.flatMap(() => Option.fromNullable(image)),
    Option.flatMap((stored) => stripKnownCdnPrefixes(stored, cdnPrefixes)),
    Option.map((originalKey) =>
      entityVariantKey({ originalKey, width: NOTIFICATION_AVATAR_WIDTH, format: "webp" }),
    ),
    Option.getOrElse(() => image),
  );
});
