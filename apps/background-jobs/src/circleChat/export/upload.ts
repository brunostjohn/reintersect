import type { ExportCursor, ExportPart, FeedTarget } from "./types.ts";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { Array, Effect, Number, Option, Schema } from "effect";
import { type ExportObject, StructuringExportStorage } from "#services/structuringExportStorage";
import { EXPORT_LAYOUT_VERSION, manifestKey } from "./layout.ts";
import { EXPORT_STORAGE_RETRY } from "./limits.ts";

export class StructuringExportVerifyError extends Schema.TaggedError<StructuringExportVerifyError>()(
  "StructuringExportVerifyError",
  { key: Schema.String, expectedBytes: Schema.Number, storedBytes: Schema.NullOr(Schema.Number) },
) {}

const encoder = new TextEncoder();

const putVerified = Effect.fn("circleChat.export.putVerified")(function* (object: ExportObject) {
  const storage = yield* StructuringExportStorage;

  yield* storage.put(object);

  const stored = yield* storage.head(object.key);
  const storedBytes = Option.getOrNull(Option.map(stored, ({ bytes }) => bytes));

  if (storedBytes !== object.body.byteLength) {
    return yield* new StructuringExportVerifyError({
      key: object.key,
      expectedBytes: object.body.byteLength,
      storedBytes,
    });
  }
});

const verifiedPut = (object: ExportObject) =>
  putVerified(object).pipe(Effect.retry(EXPORT_STORAGE_RETRY));

export interface UploadPartOptions {
  readonly key: string;
  readonly records: ReadonlyArray<unknown>;
  readonly first: ExportCursor;
  readonly last: ExportCursor;
}

export const uploadPart = Effect.fn("circleChat.export.uploadPart")(function* ({
  key,
  records,
  first,
  last,
}: UploadPartOptions) {
  const body = yield* Effect.sync(() =>
    gzipSync(
      encoder.encode(
        Array.join(
          Array.map(records, (row) => `${JSON.stringify(row)}\n`),
          "",
        ),
      ),
    ),
  );

  yield* verifiedPut({ key, body, contentType: "application/gzip" });

  return {
    key,
    rows: records.length,
    bytes: body.byteLength,
    sha256: createHash("sha256").update(body).digest("hex"),
    first,
    last,
  } satisfies ExportPart;
});

export interface WriteManifestOptions {
  readonly prefix: string;
  readonly target: FeedTarget;
  readonly cursorBefore: ExportCursor;
  readonly parts: Array.NonEmptyReadonlyArray<ExportPart>;
}

export const writeManifest = ({ prefix, target, cursorBefore, parts }: WriteManifestOptions) =>
  verifiedPut({
    key: manifestKey(prefix),
    body: encoder.encode(
      JSON.stringify(
        {
          layout: EXPORT_LAYOUT_VERSION,
          feed: target.feed,
          workspace: target.workspace,
          run: target.run,
          startedAt: target.startedAt,
          settleBefore: target.settleBefore,
          contractVersion: STRUCTURING_CONTRACT_VERSION,
          cursorBefore,
          cursorAfter: Array.lastNonEmpty(parts).last,
          rows: Number.sumAll(Array.map(parts, ({ rows }) => rows)),
          parts,
        },
        null,
        2,
      ),
    ),
    contentType: "application/json",
  });
