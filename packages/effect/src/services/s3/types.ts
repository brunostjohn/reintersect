import type { Readable } from "node:stream";

export interface UploadFileOptions {
  readonly bucket?: "apollo" | "aphrodite";
  readonly contentLength?: number;
  readonly contentType?: string;
  readonly file: string | Uint8Array | Buffer | Readable | ReadableStream<Uint8Array> | ArrayBuffer;
  readonly key: string;
}

export interface CreatePutObjectCommandOptions {
  readonly bucket: string;
  readonly contentLength?: number;
  readonly contentType?: string;
  readonly file: UploadFileOptions["file"];
  readonly key: string;
}

export interface GetFileOptions<K> {
  readonly cacheControl?: string;
  readonly cdn?: string;
  readonly expireIn?: number;
  readonly fileName?: string;
  readonly key?: K | null;
}
