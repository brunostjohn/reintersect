import { createMutation } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { toast } from "svelte-sonner";
import { ATTACHMENT_DOWNLOAD_FAILED } from "$lib/components/agents/model";
import { AgentAttachmentClient, eq } from "$lib/effect";

export interface AttachmentDownloadRequest {
  id: string;
  variant?: "jpeg";
}

export const useAttachmentDownload = () => {
  const mutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["downloadAgentAttachment"],
      mutationFn: Effect.fnUntraced(function* ({ id, variant }: AttachmentDownloadRequest) {
        const client = yield* AgentAttachmentClient;

        return yield* client.download(id, variant);
      }),
    }),
  );

  const download = async (request: AttachmentDownloadRequest) => {
    const file = await mutation.mutateAsync(request).catch(() => undefined);

    if (file === undefined) {
      toast.error(ATTACHMENT_DOWNLOAD_FAILED);
      return;
    }

    const anchor = document.createElement("a");

    anchor.href = file.url;
    anchor.download = file.fileName;
    anchor.rel = "noopener";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  };

  return {
    download,
    get pending() {
      return mutation.isPending;
    },
  };
};
