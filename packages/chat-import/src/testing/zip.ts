import type { ZipFixtureEntry } from "./types.ts";
import { FileSystem } from "@effect/platform";
import { Array, Chunk, Effect, Stream } from "effect";
import yazl from "yazl";

const FIXED_MTIME = new Date("2026-01-01T00:00:00Z");

interface BuildZipOptions {
  readonly entries: ReadonlyArray<ZipFixtureEntry>;
  readonly zip64?: boolean;
}

export const buildZip = Effect.fn("chatImport.buildZip")(function* ({
  entries,
  zip64 = false,
}: BuildZipOptions) {
  const zip = yield* Effect.sync(() => {
    const file = new yazl.ZipFile();

    Array.forEach(entries, (entry) =>
      file.addBuffer(Buffer.from(entry.content), entry.name, {
        mtime: FIXED_MTIME,
        forceZip64Format: zip64,
      }),
    );
    file.end({ forceZip64Format: zip64, comment: "" });

    return file;
  });

  const chunks = yield* Stream.fromAsyncIterable(zip.outputStream, (cause) => cause).pipe(
    Stream.map((chunk) => (typeof chunk === "string" ? Buffer.from(chunk, "binary") : chunk)),
    Stream.runCollect,
    Effect.orDie,
  );

  return new Uint8Array(Buffer.concat(Chunk.toReadonlyArray(chunks)));
});

interface WriteZipOptions extends BuildZipOptions {
  readonly path: string;
}

export const writeZip = Effect.fn("chatImport.writeZip")(function* ({
  path,
  ...options
}: WriteZipOptions) {
  const fs = yield* FileSystem.FileSystem;

  const bytes = yield* buildZip(options);

  yield* fs.writeFile(path, bytes);
});
