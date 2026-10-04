import type { Readable } from "node:stream";

export interface UploadFileOptions {
  readonly bucket?: "apollo" | "aphrodite";
  readonly cacheControl?: string;
  readonly contentLength?: number;
  readonly contentType?: string;
  readonly file: string | Uint8Array | Buffer | Readable | ReadableStream<Uint8Array> | ArrayBuffer;
  readonly key: string;
}

export interface ReadFileOptions {
  readonly bucket: "apollo" | "aphrodite";
  readonly key: string;
}

export interface CopyFileOptions {
  readonly sourceBucket: "apollo" | "aphrodite";
  readonly sourceKey: string;
  readonly bucket: "apollo" | "aphrodite";
  readonly key: string;
}

export interface DeleteFilesOptions {
  readonly bucket?: "apollo" | "aphrodite";
  readonly keys: ReadonlyArray<string>;
}

export interface ListKeysOptions {
  readonly bucket: "apollo" | "aphrodite";
  readonly prefix: string;
}

export interface AgentAttachmentObjectOptions {
  readonly key: string;
}

export interface CreateAgentAttachmentUploadOptions extends AgentAttachmentObjectOptions {
  readonly contentLength: number;
  readonly contentType: string;
}

export interface CreateSlackExportUploadOptions extends AgentAttachmentObjectOptions {
  readonly contentLength: number;
}

export type S3ObjectBucket = "apollo" | "aphrodite" | "agentAttachments";

export interface S3ObjectOptions {
  readonly bucket: S3ObjectBucket;
  readonly key: string;
}

export interface S3ObjectHead {
  readonly contentLength: number;
  readonly etag: string;
}

export interface CopyAgentAttachmentOptions {
  readonly destinationKey: string;
  readonly sourceKey: string;
}

export interface UploadAgentAttachmentOptions extends CreateAgentAttachmentUploadOptions {
  readonly file: UploadFileOptions["file"];
}

export interface AgentAttachmentObjectMetadata {
  readonly contentLength: number;
  readonly contentType: string;
  readonly etag: string;
}

export interface CreatePutObjectCommandOptions {
  readonly bucket: string;
  readonly cacheControl?: string;
  readonly contentLength?: number;
  readonly contentType?: string;
  readonly file: UploadFileOptions["file"];
  readonly key: string;
}

export type ContentDispositionType = "attachment" | "inline";

export interface GetFileOptions<K> {
  readonly cacheControl?: string;
  readonly cdn?: string;
  readonly disposition?: ContentDispositionType;
  readonly expireIn?: number;
  readonly fileName?: string;
  readonly key?: K | null;
  readonly responseContentType?: string;
}
