import { m } from "@reintersect/copy/messages";
import { createMutation } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { toast } from "svelte-sonner";
import { APIClient, eq } from "$lib/effect";

export const useTrayDownload = () => {
  const mutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["downloadFile"],
      mutationFn: Effect.fnUntraced(function* (fileUploadId: string) {
        const client = yield* APIClient;

        return yield* client.Files.download({ path: { id: fileUploadId }, urlParams: {} });
      }),
    }),
  );

  const download = (fileUploadId: string) =>
    mutation.mutate(fileUploadId, {
      onSuccess: ({ url, fileName }) => {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = fileName;
        anchor.click();
      },
      onError: () => {
        toast.error(m.circle_chat_stream_download_failed());
      },
    });

  return { download };
};
