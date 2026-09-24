import Download from "@lucide/svelte/icons/download";
import { createMutation } from "@tanstack/svelte-query";
import { getContext } from "svelte";
import { toast } from "svelte-sonner";
import {
  UPLOAD_PROVIDER_CONTEXT_KEY,
  type UploadProviderContext,
} from "#svelte/nodes/file/uploadProviderContext.ts";
import { useRichContentActions } from "#svelte/richContentActions.ts";

export const SAVE_IMAGE_LABEL = "Save image";

interface SavedImage {
  url: string;
  fileName: string;
}

export const downloadSavedImage = ({ url, fileName }: SavedImage) => {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
};

export const useSaveImageAction = (getFileUploadId: () => string | undefined) => {
  const provider = getContext<UploadProviderContext | undefined>(UPLOAD_PROVIDER_CONTEXT_KEY);
  if (!provider) return undefined;

  const save = createMutation(() => ({
    ...provider.downloadImageMutationOptions,
    onSuccess: downloadSavedImage,
    onError: () => {
      toast.error("Could not save image. Try again.");
    },
  }));

  return useRichContentActions(() => {
    const fileUploadId = getFileUploadId();
    if (fileUploadId === undefined) return [];

    return [
      {
        id: "image.save",
        label: SAVE_IMAGE_LABEL,
        icon: Download,
        enabled: !save.isPending,
        execute: () => save.mutateAsync(fileUploadId),
      },
    ];
  });
};
