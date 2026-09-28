import type { Entry, ZipFile } from "yauzl";
import type { ReadZipEntryOptions, ZipArchive } from "./types.ts";
import { Array, Chunk, Effect, HashMap, Option, Stream } from "effect";
import yauzl from "yauzl";
import { ZipEntryReadError, ZipEntryTooLargeError, ZipOpenError } from "./errors.ts";

const errorMessage = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

const isDirectory = (entry: Entry) => entry.fileName.endsWith("/");

interface ReadEntryBytesOptions {
  readonly zipfile: ZipFile;
  readonly entry: Entry;
  readonly maxBytes: number;
}

const readEntryBytes = ({ zipfile, entry, maxBytes }: ReadEntryBytesOptions) => {
  const entryName = entry.fileName;
  const readError = (cause: unknown) =>
    new ZipEntryReadError({ entryName, message: errorMessage(cause) });

  return Effect.tryPromise({
    try: () => zipfile.openReadStreamPromise(entry),
    catch: readError,
  }).pipe(
    Effect.flatMap((readable) =>
      Stream.fromAsyncIterable<Uint8Array, ZipEntryReadError>(readable, readError).pipe(
        Stream.runFoldEffect(
          { sizeBytes: 0, chunks: Chunk.empty<Uint8Array>() },
          (accumulated, chunk) => {
            const sizeBytes = accumulated.sizeBytes + chunk.byteLength;

            return sizeBytes > maxBytes
              ? Effect.fail(new ZipEntryTooLargeError({ entryName, maxBytes, sizeBytes }))
              : Effect.succeed({ sizeBytes, chunks: Chunk.append(accumulated.chunks, chunk) });
          },
        ),
      ),
    ),
    Effect.map(({ chunks }) => new Uint8Array(Buffer.concat(Chunk.toReadonlyArray(chunks)))),
  );
};

const makeArchive = (zipfile: ZipFile, entries: ReadonlyArray<Entry>): ZipArchive => {
  const files = Array.filter(entries, (entry) => !isDirectory(entry));
  const byName = HashMap.fromIterable(
    Array.map(files, (entry) => [entry.fileName, entry] as const),
  );

  return {
    entries: Array.map(files, (entry) => ({
      name: entry.fileName,
      uncompressedSize: entry.uncompressedSize,
      compressedSize: entry.compressedSize,
    })),
    readEntry: Effect.fn("slackExport.readZipEntry")(function* (
      name: string,
      { maxBytes }: ReadZipEntryOptions,
    ) {
      const entry = yield* Option.match(HashMap.get(byName, name), {
        onNone: () =>
          Effect.fail(new ZipEntryReadError({ entryName: name, message: "Entry not found" })),
        onSome: Effect.succeed,
      });

      if (entry.uncompressedSize > maxBytes) {
        return yield* new ZipEntryTooLargeError({
          entryName: name,
          maxBytes,
          sizeBytes: entry.uncompressedSize,
        });
      }

      return yield* readEntryBytes({ zipfile, entry, maxBytes });
    }),
  };
};

export const openZipArchive = Effect.fn("slackExport.openZipArchive")(function* (path: string) {
  const zipfile = yield* Effect.acquireRelease(
    Effect.tryPromise({
      try: () => yauzl.openPromise(path, { lazyEntries: true, autoClose: false }),
      catch: (cause) => new ZipOpenError({ message: errorMessage(cause) }),
    }),
    (opened) => Effect.sync(() => opened.close()),
  );

  const entries = yield* Stream.fromAsyncIterable(
    zipfile.eachEntry(),
    (cause) => new ZipOpenError({ message: errorMessage(cause) }),
  ).pipe(Stream.runCollect);

  yield* Effect.annotateCurrentSpan("slackExport.zipEntries", Chunk.size(entries));

  return makeArchive(zipfile, Chunk.toReadonlyArray(entries));
});
