import Download from "@lucide/svelte/icons/download";
import { m } from "@reintersect/copy/messages";
import { createMutation } from "@tanstack/svelte-query";
import { toast } from "svelte-sonner";
import { useMediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
import { useRichContentActions } from "#svelte/richContentActions.ts";

export const SAVE_IMAGE_LABEL = m.common_actions_save_image();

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
  const downloads = useMediaAdapter()?.downloads;
  if (!downloads) return undefined;

  const save = createMutation(() => ({
    ...downloads.image,
    onSuccess: downloadSavedImage,
    onError: () => {
      toast.error(m.editor_image_save_failed());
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
