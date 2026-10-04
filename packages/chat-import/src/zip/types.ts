import type { Effect } from "effect";
import type { ZipEntryReadError, ZipEntryTooLargeError } from "./errors.ts";

export interface ZipEntryInfo {
  readonly name: string;
  readonly uncompressedSize: number;
  readonly compressedSize: number;
}

export interface ReadZipEntryOptions {
  readonly maxBytes: number;
}

export interface ZipArchive {
  readonly entries: ReadonlyArray<ZipEntryInfo>;
  readonly readEntry: (
    name: string,
    options: ReadZipEntryOptions,
  ) => Effect.Effect<Uint8Array, ZipEntryReadError | ZipEntryTooLargeError>;
}
