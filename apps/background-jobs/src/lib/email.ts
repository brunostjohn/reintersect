import type { EmailSender, EmailWorkspace } from "@reintersect/emails";
import type { ReactElement } from "react";
import { AVATAR_JPEG_WIDTH, entityVariantKey } from "@reintersect/effect/imageVariants";
import { userDisplayName } from "@reintersect/effect/utils";
import { renderEmail } from "@reintersect/emails";
import { Array, Effect, Option, pipe } from "effect";
import { knownCdnPrefixes } from "#assets/cdnPrefixes";

const ABSOLUTE_URL = /^https?:\/\//iu;

export interface EmailImageSource {
  readonly image?: string | null;
  readonly imageTransformedAt?: Date | null;
}

interface CdnImageOptions {
  readonly image: string;
  readonly transformed: boolean;
  readonly prefixes: readonly string[];
}

const cdnImageUrl = ({ image, transformed, prefixes }: CdnImageOptions) => {
  const stored = Array.findFirst(prefixes, (prefix) => image.startsWith(prefix));

  if (Option.isNone(stored) && ABSOLUTE_URL.test(image)) return Option.some(image);

  return pipe(
    stored,
    Option.orElse(() => Array.last(prefixes)),
    Option.map((origin) => {
      const originalKey = image.startsWith(origin) ? image.slice(origin.length) : image;

      return transformed
        ? `${origin}${entityVariantKey({ originalKey, width: AVATAR_JPEG_WIDTH, format: "jpeg" })}`
        : `${origin}${originalKey}`;
    }),
  );
};

export const emailImageUrl = Effect.fn("email.imageUrl")(function* ({
  image,
  imageTransformedAt,
}: EmailImageSource) {
  const prefixes = yield* Effect.orDie(knownCdnPrefixes);

  return Option.flatMap(Option.fromNullable(image), (stored) =>
    cdnImageUrl({ image: stored, transformed: imageTransformedAt != null, prefixes }),
  );
});

export interface EmailPersonSource {
  readonly id: string;
  readonly user: EmailImageSource & {
    readonly name?: string | null;
    readonly firstName?: string | null;
    readonly lastName?: string | null;
  };
}

export const emailSender = Effect.fn("email.sender")(function* ({ id, user }: EmailPersonSource) {
  const photoUrl = yield* emailImageUrl(user);

  return {
    name: userDisplayName(user),
    seed: id,
    photoUrl: Option.getOrNull(photoUrl),
  } satisfies EmailSender;
});

export interface EmailWorkspaceSource {
  readonly id: string;
  readonly name: string;
  readonly logo?: string | null;
  readonly imageTransformedAt?: Date | null;
}

export const emailWorkspace = Effect.fn("email.workspace")(function* ({
  id,
  name,
  logo,
  imageTransformedAt,
}: EmailWorkspaceSource) {
  const logoUrl = yield* emailImageUrl({ image: logo, imageTransformedAt });

  return { name, seed: id, logoUrl: Option.getOrNull(logoUrl) } satisfies EmailWorkspace;
});

export const renderedEmail = <Email extends { readonly react: ReactElement }>({
  react,
  ...email
}: Email) =>
  Effect.map(
    Effect.promise(() => renderEmail(react)),
    ({ html, text }) => ({
      ...email,
      html,
      text,
    }),
  ).pipe(Effect.withSpan("email.render"));
