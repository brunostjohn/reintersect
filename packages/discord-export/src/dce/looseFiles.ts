import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { DceLooseFile } from "./types.ts";
import { ZipEntryReadError, ZipEntryTooLargeError } from "@reintersect/chat-import/zip";
import { Array, Effect, HashMap, Option } from "effect";

interface SizeCheckOptions {
  readonly entryName: string;
  readonly sizeBytes: number;
  readonly maxBytes: number;
}

const ensureWithinLimit = ({ entryName, sizeBytes, maxBytes }: SizeCheckOptions) =>
  Effect.when(
    Effect.fail(new ZipEntryTooLargeError({ entryName, maxBytes, sizeBytes })),
    () => sizeBytes > maxBytes,
  );

export const looseFilesArchive = (files: ReadonlyArray<DceLooseFile>): ZipArchive => {
  const byName = HashMap.fromIterable(Array.map(files, (file) => [file.name, file] as const));

  return {
    entries: Array.map(files, (file) => ({
      name: file.name,
      uncompressedSize: file.sizeBytes,
      compressedSize: file.sizeBytes,
    })),
    readEntry: (entryName, { maxBytes }) =>
      Option.match(HashMap.get(byName, entryName), {
        onNone: () => Effect.fail(new ZipEntryReadError({ entryName, message: "Entry not found" })),
        onSome: (file) =>
          ensureWithinLimit({ entryName, sizeBytes: file.sizeBytes, maxBytes }).pipe(
            Effect.zipRight(file.read),
            Effect.tap((bytes) =>
              ensureWithinLimit({ entryName, sizeBytes: bytes.byteLength, maxBytes }),
            ),
          ),
      }),
  };
};
