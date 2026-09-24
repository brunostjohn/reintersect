import type { AvatarRootProps, DialogContentProps, WithChildren } from "bits-ui";
import type { Snippet } from "svelte";
import type { HTMLInputAttributes } from "svelte/elements";

export type ImageCropperRootProps = HTMLInputAttributes &
  WithChildren<{
    id?: string;
    src?: string;
    maxOutputSize?: number;
    onCropped?: (blob: Blob) => void;
  }>;

export type ImageCropperDialogProps = DialogContentProps;

export type ImageCropperPreviewProps = Omit<AvatarRootProps, "child"> & {
  child?: Snippet<[{ src: string }]>;
};
