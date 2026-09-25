import { entityVariantKey, stripKnownCdnPrefixes } from "@reintersect/effect/imageVariants";
import { ActorAvatar } from "@reintersect/effect/utils";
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

interface ActorNotificationAvatarOptions {
  readonly avatar: Option.Option<ActorAvatar>;
  readonly imageTransformedAt: Date | null;
}

export const actorNotificationAvatar = Effect.fn("notifications.actorAvatar")(function* ({
  avatar,
  imageTransformedAt,
}: ActorNotificationAvatarOptions) {
  if (Option.isNone(avatar) || avatar.value._tag !== "StorageKey") return avatar;

  const key = yield* notificationAvatarKey({ image: avatar.value.key, imageTransformedAt });

  return Option.map(Option.fromNullable(key), (variantKey) =>
    ActorAvatar.StorageKey({ key: variantKey }),
  );
});
