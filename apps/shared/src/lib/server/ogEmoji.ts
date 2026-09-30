import { Effect, Either, Encoding } from "effect";
import { openAppleEmojiFont } from "$lib/og/appleEmoji";

const dataUriBytes = (dataUri: string) =>
  Either.getOrThrow(Encoding.decodeBase64(dataUri.slice(dataUri.indexOf(",") + 1)));

export const loadOgEmojiFont = Effect.runSync(
  Effect.cached(
    Effect.promise(() => import("./fonts/AppleColorEmoji-64.ttf?inline")).pipe(
      Effect.map(({ default: dataUri }) => openAppleEmojiFont(dataUriBytes(dataUri))),
      Effect.withSpan("shared.og.emojiFont"),
    ),
  ),
);
