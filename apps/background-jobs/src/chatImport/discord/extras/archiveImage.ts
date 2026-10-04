import type { ArchiveOpener } from "#chatImport/discord/extras/types";
import type { ArchiveMediaRef } from "#chatImport/discord/files/archiveMedia";
import type { ImportedImage } from "#chatImport/images/types";
import { Effect, Option, pipe, Record } from "effect";
import { ARCHIVE_IMAGE_TYPES } from "#chatImport/discord/extras/constants";
import { DiscordImageUnavailableError } from "#chatImport/discord/extras/errors";

const unavailable = (reason: DiscordImageUnavailableError["reason"]) =>
  Effect.fail(new DiscordImageUnavailableError({ reason }));

const archiveImageType = (entryPath: string) =>
  pipe(
    Option.fromNullable(/\.([^./]+)$/.exec(entryPath)?.[1]),
    Option.flatMap((extension) => Record.get(ARCHIVE_IMAGE_TYPES, extension.toLowerCase())),
  );

interface ReadArchiveImageOptions {
  readonly ref: ArchiveMediaRef;
  readonly openArchive: ArchiveOpener;
  readonly maxBytes: number;
}

export const readArchiveImage = Effect.fn("chatImport.discord.readArchiveImage")(
  function* ({ ref, openArchive, maxBytes }: ReadArchiveImageOptions) {
    const contentType = archiveImageType(ref.entryPath);

    if (Option.isNone(contentType)) return yield* unavailable("unsupported");

    const archive = yield* openArchive(ref.partId);

    if (Option.isNone(archive)) return yield* unavailable("unavailable");

    const bytes = yield* archive.value.readEntry(ref.entryPath, { maxBytes });
    const image: ImportedImage = { contentType: contentType.value, bytes };

    return image;
  },
  Effect.catchTags({
    ZipEntryTooLargeError: () => unavailable("tooLarge"),
    ZipEntryReadError: () => unavailable("notFound"),
    ZipOpenError: () => unavailable("unavailable"),
    S3Error: () => unavailable("unavailable"),
    SystemError: () => unavailable("unavailable"),
    BadArgument: () => unavailable("unavailable"),
  }),
);
