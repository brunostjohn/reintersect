import {
  attachmentFileUrl,
  attachmentVariantUrl,
  getAssetUrl,
  setMediaAdapter,
} from "@reintersect/tiptap-svelte";
import { Effect } from "effect";
import { DASHBOARD_URL } from "$lib/constants";
import { APIClient, eq } from "$lib/effect";

export const provideMediaAdapter = () =>
  setMediaAdapter({
    variantUrl: attachmentVariantUrl,
    imageUrl: ({ fileUploadId, title }) => getAssetUrl("image", `${fileUploadId}/${title}`),
    fileUrl: attachmentFileUrl,
    fileContent: "api",
    downloads: {
      file: eq.mutationOptions({
        mutationKey: ["downloadFile"],
        mutationFn: Effect.fnUntraced(function* (key: string) {
          const client = yield* APIClient;
          return yield* client.Files.download({ path: { id: key }, urlParams: {} });
        }),
      }),
      image: eq.mutationOptions({
        mutationKey: ["downloadImage"],
        mutationFn: Effect.fnUntraced(function* (key: string) {
          const client = yield* APIClient;
          return yield* client.Files.download({
            path: { id: key },
            urlParams: { variant: "jpeg" },
          });
        }),
      }),
      copyLink: eq.mutationOptions({
        mutationKey: ["copyFileLink"],
        mutationFn: Effect.fnUntraced(function* (key: string) {
          const client = yield* APIClient;
          const { shareId, fileName, mimeType } = yield* client.Files.createDownloadLink({
            path: { id: key },
          });
          return {
            shareUrl: `${DASHBOARD_URL}/download/${shareId}/${encodeURIComponent(fileName)}`,
            fileName,
            mimeType,
          };
        }),
      }),
    },
  });
