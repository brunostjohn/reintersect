import type { ZipArchive } from "@reintersect/chat-import/zip";
import { Effect, Option, type Schema } from "effect";
import { ExportDecodeError } from "./errors.ts";
import { decodeJsonArray, issuePaths } from "./schema.ts";

const MANIFEST_MAX_BYTES = 64 * 1024 * 1024;

interface ReadEntryTextOptions {
  readonly archive: ZipArchive;
  readonly entryName: string;
}

export const readEntryText = ({ archive, entryName }: ReadEntryTextOptions) =>
  archive
    .readEntry(entryName, { maxBytes: MANIFEST_MAX_BYTES })
    .pipe(Effect.map((bytes) => new TextDecoder().decode(bytes)));

interface ReadManifestArrayOptions<A, I> {
  readonly archive: ZipArchive;
  readonly entryName: Option.Option<string>;
  readonly schema: Schema.Schema<A, I>;
}

export const readManifestArray = <A, I>({
  archive,
  entryName,
  schema,
}: ReadManifestArrayOptions<A, I>) =>
  Option.match(entryName, {
    onNone: () => Effect.succeed<ReadonlyArray<A>>([]),
    onSome: (name) =>
      readEntryText({ archive, entryName: name }).pipe(
        Effect.flatMap((text) => decodeJsonArray(schema, text)),
        Effect.map(({ values }) => values),
        Effect.catchTag("ParseError", (error) =>
          Effect.fail(
            new ExportDecodeError({
              entryName: name,
              message: `Manifest is not a JSON array (${issuePaths(error) || "root"})`,
            }),
          ),
        ),
      ),
  });
