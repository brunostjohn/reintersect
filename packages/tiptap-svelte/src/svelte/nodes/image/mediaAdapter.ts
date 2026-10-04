import type { FilePreviewUrls } from "@reintersect/ui/file-preview";
import type {
  CopyLinkMutationOptions,
  DownloadImageMutationOptions,
  DownloadMutationOptions,
} from "#svelte/nodes/file/uploadProviderContext.ts";
import type { AttachmentImageOptions, AttachmentVariantResolver } from "./pictureSources.ts";
import { getContext, setContext } from "svelte";

export interface MediaDownloads {
  readonly file: DownloadMutationOptions;
  readonly image: DownloadImageMutationOptions;
  readonly copyLink?: CopyLinkMutationOptions;
}

export interface MediaAdapter {
  readonly variantUrl: AttachmentVariantResolver;
  readonly imageUrl: (image: AttachmentImageOptions) => string | undefined;
  readonly fileUrl: (file: AttachmentImageOptions) => string | undefined;
  readonly fileContent: NonNullable<FilePreviewUrls["content"]>;
  readonly downloads?: MediaDownloads;
}

const MEDIA_ADAPTER_KEY: unique symbol = Symbol.for("@reintersect/tiptap/media-adapter");

export const setMediaAdapter = (adapter: MediaAdapter) => setContext(MEDIA_ADAPTER_KEY, adapter);

export const useMediaAdapter = () => getContext<MediaAdapter | undefined>(MEDIA_ADAPTER_KEY);
