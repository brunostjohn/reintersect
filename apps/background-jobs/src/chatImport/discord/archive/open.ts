import type { ArchiveMessageFile } from "@reintersect/chat-import";
import type { ZipArchive } from "@reintersect/chat-import/zip";
import type {
  ArchiveAssets,
  DiscordExportPartSource,
  OpenedExportPart,
} from "#chatImport/discord/archive/types";
import type { ArchiveMediaRef } from "#chatImport/discord/files/archiveMedia";
import { FileSystem } from "@effect/platform";
import { ZipEntryReadError } from "@reintersect/chat-import/zip";
import { DISCORD_ARCHIVE_FILE_MODE, looseFilesArchive } from "@reintersect/discord-export";
import { S3Service } from "@reintersect/effect/services";
import { Array, Effect, HashMap, HashSet, Option, pipe, Stream } from "effect";
import { DISCORD_LOOSE_EXPORT_EXTENSION } from "#chatImport/discord/archive/constants";
import { archiveMediaRef } from "#chatImport/discord/files/archiveMedia";
import { openExportPart } from "#chatImport/exportArchive";

const REMOTE_URL = /^https?:\/\//i;

const openLooseExport = Effect.fn("chatImport.discord.openLooseExport")(function* ({
  objectKey,
  fileName,
}: DiscordExportPartSource) {
  const fs = yield* FileSystem.FileSystem;
  const s3 = yield* S3Service;

  const directory = yield* fs.makeTempDirectoryScoped({ prefix: "chat-export-" });
  const path = `${directory}/part.json`;

  yield* s3
    .streamObject({ bucket: "agentAttachments", key: objectKey })
    .pipe(Stream.run(fs.sink(path)));

  const { size } = yield* fs.stat(path);

  return looseFilesArchive([
    {
      name: fileName,
      sizeBytes: Number(size),
      read: fs
        .readFile(path)
        .pipe(
          Effect.mapError(
            (error) => new ZipEntryReadError({ entryName: fileName, message: error.message }),
          ),
        ),
    },
  ]);
});

export const openDiscordExportPart = Effect.fn("chatImport.discord.openExportPart")(function* (
  part: DiscordExportPartSource,
) {
  yield* Effect.annotateCurrentSpan({ "chat_import.part_id": part.id });

  const archive = yield* Effect.if(
    part.fileName.toLowerCase().endsWith(DISCORD_LOOSE_EXPORT_EXTENSION),
    { onTrue: () => openLooseExport(part), onFalse: () => openExportPart(part.objectKey) },
  );

  return { partId: part.id, archive } satisfies OpenedExportPart;
});

export const splitArchivePath = (path: string) => {
  const slash = path.indexOf("/");

  return Option.liftPredicate(
    { partId: path.slice(0, slash), entryPath: path.slice(slash + 1) } satisfies ArchiveMediaRef,
    ({ partId, entryPath }) => slash > 0 && partId.length > 0 && entryPath.length > 0,
  );
};

export const compositeArchive = (parts: ReadonlyArray<OpenedExportPart>): ZipArchive => {
  const archives = HashMap.fromIterable(
    Array.map(parts, ({ partId, archive }) => [partId, archive] as const),
  );

  return {
    entries: Array.flatMap(parts, ({ partId, archive }) =>
      Array.map(archive.entries, (entry) => ({ ...entry, name: `${partId}/${entry.name}` })),
    ),
    readEntry: (name, options) =>
      pipe(
        splitArchivePath(name),
        Option.flatMap(({ partId, entryPath }) =>
          Option.map(HashMap.get(archives, partId), (archive) => ({ archive, entryPath })),
        ),
        Option.match({
          onNone: () =>
            Effect.fail(new ZipEntryReadError({ entryName: name, message: "Not found" })),
          onSome: ({ archive, entryPath }) => archive.readEntry(entryPath, options),
        }),
      ),
  };
};

export const archiveAssets = (archive: ZipArchive) =>
  HashSet.fromIterable(Array.map(archive.entries, ({ name }) => name));

const archivePathRef = (assets: ArchiveAssets, path: string) =>
  pipe(
    Option.liftPredicate(path, (candidate) => HashSet.has(assets, candidate)),
    Option.flatMap(splitArchivePath),
    Option.map(archiveMediaRef),
  );

export const resolveArchiveAsset = (assets: ArchiveAssets, value: string | null) =>
  pipe(
    Option.fromNullable(value),
    Option.flatMap((url) =>
      REMOTE_URL.test(url) ? Option.some(url) : archivePathRef(assets, url),
    ),
    Option.getOrNull,
  );

export const resolveArchiveFile = (assets: ArchiveAssets, file: ArchiveMessageFile) =>
  file.mode === DISCORD_ARCHIVE_FILE_MODE
    ? {
        ...file,
        downloadUrl: Option.getOrNull(
          Option.flatMap(Option.fromNullable(file.downloadUrl), (path) =>
            archivePathRef(assets, path),
          ),
        ),
      }
    : file;
