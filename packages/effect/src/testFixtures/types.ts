import type { Effect } from "effect";
import type { GetFileOptions, UploadFileOptions } from "#services/s3/index";

export interface StoredS3File {
  readonly bucket: "apollo" | "aphrodite";
  readonly cacheControl?: string;
  readonly contentLength?: number;
  readonly contentType?: string;
  readonly file: UploadFileOptions["file"];
  readonly key: string;
}

export interface DeletedS3File {
  readonly bucket: "apollo" | "aphrodite";
  readonly key: string;
}

export interface CopiedS3File {
  readonly sourceBucket: "apollo" | "aphrodite";
  readonly sourceKey: string;
  readonly bucket: "apollo" | "aphrodite";
  readonly key: string;
}

export interface SignedS3File {
  readonly cdn: string;
  readonly key: string;
}

export interface S3TestService {
  readonly getCopiedFiles: Effect.Effect<ReadonlyArray<CopiedS3File>>;
  readonly getDeletedFiles: Effect.Effect<ReadonlyArray<DeletedS3File>>;
  readonly getSignedFiles: Effect.Effect<ReadonlyArray<SignedS3File>>;
  readonly getUploadedFiles: Effect.Effect<ReadonlyArray<StoredS3File>>;
  readonly recordCopiedFile: (file: CopiedS3File) => Effect.Effect<void>;
  readonly recordDeletedFile: (file: DeletedS3File) => Effect.Effect<void>;
  readonly recordSignedFile: (file: SignedS3File) => Effect.Effect<void>;
  readonly recordUploadedFile: (file: StoredS3File) => Effect.Effect<void>;
}

export type S3TestGetFileOptions = GetFileOptions<string>;
