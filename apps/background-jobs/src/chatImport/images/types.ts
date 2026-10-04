import type { Effect, Either } from "effect";

export interface ImportedImage {
  readonly contentType: string;
  readonly bytes: Uint8Array;
}

export interface EmojiEntry {
  readonly sourceName: string;
  readonly name: string;
  readonly url: string;
}

export interface ResolvedEmojiManifest {
  readonly emoji: ReadonlyArray<EmojiEntry>;
  readonly skipped: ReadonlyArray<string>;
}

export type EmojiDownloadSkipReason =
  | "notFound"
  | "tooLarge"
  | "unsupported"
  | "decode"
  | "unavailable";

export type EmojiDownload<E, R> = Effect.Effect<
  Either.Either<ImportedImage, EmojiDownloadSkipReason>,
  E,
  R
>;

export interface AvatarPerson {
  readonly id: string;
  readonly avatarUrl: string;
  readonly actorId: string | null;
}

export type AvatarDownload<E, R> = Effect.Effect<Either.Either<ImportedImage, string>, E, R>;
