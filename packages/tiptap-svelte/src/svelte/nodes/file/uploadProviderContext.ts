import type { MutationOptions } from "@tanstack/query-core";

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

export interface UploadProviderContext {
  uploadMutationOptions: UploadMutationOptions;
  downloadMutationOptions: DownloadMutationOptions;
  downloadImageMutationOptions: DownloadImageMutationOptions;
  copyLinkMutationOptions: CopyLinkMutationOptions;
}

export const UPLOAD_PROVIDER_CONTEXT_KEY = Symbol.for("@reintersect/tiptap/upload-provider");
