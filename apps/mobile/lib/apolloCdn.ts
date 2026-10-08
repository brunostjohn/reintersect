import type { EntityImageContext } from "@reintersect/effect/imageVariants";
import {
  AVATAR_IMAGE_WIDTHS,
  cdnPrefixesForStage,
  EMOJI_IMAGE_WIDTHS,
  entityVariantKey,
  stripKnownCdnPrefixes,
} from "@reintersect/effect/imageVariants";
import { Array, Option, pipe } from "effect";

export const AVATAR_RUNG = 128;

export const LARGE_AVATAR_RUNG = 256;

export const EMOJI_RUNG = 64;

export const LARGE_EMOJI_RUNG = 128;

const LARGE_AVATAR_POINTS = 42;

const ABSOLUTE_URL = /^https?:\/\//i;

const LOCAL_STAGES = ["development", "undeployed"];

const configuredStage =
  process.env.EXPO_PUBLIC_APP_STAGE ?? process.env.EXPO_APP_STAGE ?? "local-dev";

const apolloStage = Array.contains(LOCAL_STAGES, configuredStage) ? "local-dev" : configuredStage;

const APOLLO_PREFIX =
  apolloStage === "production"
    ? "https://apollo.cdn.reintersect.com/"
    : `https://${apolloStage}.apollo.cdn-internal.corp.reintersect.com/`;

const CDN_PREFIXES = cdnPrefixesForStage(apolloStage);

const ENTITY_WIDTHS = { avatar: AVATAR_IMAGE_WIDTHS, emoji: EMOJI_IMAGE_WIDTHS };

export const avatarRung = (points: number) =>
  points > LARGE_AVATAR_POINTS ? LARGE_AVATAR_RUNG : AVATAR_RUNG;

export const wrapApollo = (key?: string | null) => {
  if (!key) return undefined;
  if (ABSOLUTE_URL.test(key)) return key;
  return `${APOLLO_PREFIX}${key}`;
};

interface EntityImageUriOptions {
  readonly image: string | null | undefined;
  readonly imageTransformedAt: number | Date | null | undefined;
  readonly context: Exclude<EntityImageContext, "banner">;
  readonly width: number;
}

export const entityImageUri = ({
  image,
  imageTransformedAt,
  context,
  width,
}: EntityImageUriOptions) => {
  const widths = ENTITY_WIDTHS[context];

  return pipe(
    Option.fromNullable(imageTransformedAt),
    Option.flatMap(() => Option.fromNullable(image)),
    Option.flatMap((stored) => stripKnownCdnPrefixes(stored, CDN_PREFIXES)),
    Option.map((originalKey) =>
      entityVariantKey({
        originalKey,
        width: pipe(
          Array.findFirst(widths, (rung) => rung >= width),
          Option.getOrElse(() => Array.lastNonEmpty(widths)),
        ),
        format: "webp",
      }),
    ),
    Option.match({ onNone: () => wrapApollo(image), onSome: wrapApollo }),
  );
};
