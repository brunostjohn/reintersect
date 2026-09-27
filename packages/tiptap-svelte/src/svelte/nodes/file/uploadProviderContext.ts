import type { MutationOptions } from "@tanstack/query-core";
import type { Either } from "effect";

type MutationConfiguration<TData, TVariables> = Pick<
  MutationOptions<TData, Error, TVariables>,
  "mutationFn" | "mutationKey"
>;

export interface UploadVariables {
  file: File;
  abortSignal?: AbortSignal;
}

export type UploadMutationOptions = MutationConfiguration<{ id: string }, UploadVariables>;

export type DownloadMutationOptions = MutationConfiguration<
  { url: string; fileName: string; mimeType: string },
  string
>;

export type DownloadImageMutationOptions = MutationConfiguration<
  { url: string; fileName: string; mimeType: string },
  string
>;

export type CopyLinkMutationOptions = MutationConfiguration<
  { shareUrl: string; fileName: string; mimeType: string },
  string
>;

export interface VideoUploadRequest {
  fileName: string;
  mimeType: string;
  fileSize: number;
}

export interface VideoUploadTarget {
  fileUploadId: string;
  uploadId: string;
  uploadUrl: string;
}

export type VideoUploadCreateFailure = "rejected" | "network";

export type VideoUploadCompleteFailure = "not_received" | "failed" | "network";

export type VideoUploadAssetStatus = "Uploading" | "Preparing" | "Ready" | "Errored";

export interface VideoUploadCompletion {
  status: VideoUploadAssetStatus;
}

export type VideoUploadFailureCategory =
  | "create_rejected"
  | "network"
  | "upload_rejected"
  | "complete_failed"
  | "unknown";

export type VideoUploadSizeBucket = "lt_100mb" | "lt_500mb" | "lt_1gb" | "lt_2gb";

export type VideoUploadSurface = "posts" | "comments" | "messages" | "unknown";

export interface VideoUploadFailure {
  failureCategory: VideoUploadFailureCategory;
  retryable: boolean;
  sizeBucket: VideoUploadSizeBucket;
  surface: VideoUploadSurface;
}

export interface VideoUploadProvider {
  create: (
    request: VideoUploadRequest,
    signal: AbortSignal,
  ) => Promise<Either.Either<VideoUploadTarget, VideoUploadCreateFailure>>;
  complete: (
    fileUploadId: string,
    signal: AbortSignal,
  ) => Promise<Either.Either<VideoUploadCompletion, VideoUploadCompleteFailure>>;
  onFailed: (outcome: VideoUploadFailure) => void;
}

export interface UploadProviderContext {
  uploadMutationOptions: UploadMutationOptions;
  downloadMutationOptions: DownloadMutationOptions;
  downloadImageMutationOptions: DownloadImageMutationOptions;
  copyLinkMutationOptions: CopyLinkMutationOptions;
  videoUpload: VideoUploadProvider;
}

export const UPLOAD_PROVIDER_CONTEXT_KEY = Symbol.for("@reintersect/tiptap/upload-provider");
