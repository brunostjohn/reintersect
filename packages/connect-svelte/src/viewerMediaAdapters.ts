import type { AttachmentImageOptions } from "@reintersect/tiptap-svelte/adapters";
import type { ViewResources } from "./types";
import type { ViewerContentStore } from "./viewerContentStore.svelte";
import {
  fromTanstackQuery,
  refreshableQuery,
  setMediaAdapter,
  setVideoAdapter,
} from "@reintersect/tiptap-svelte/adapters";
import { Effect, Option, Record } from "effect";
import { resolveBackendUrl } from "./backendUrl";
import {
  assetDownloadUrl,
  assetInlineUrl,
  assetVariantUrl,
  momentPath,
  videoAssetData,
  videoPlayback,
  videoPosterSources,
} from "./viewerNodeData";

const videoOf = (resources: ViewResources, fileUploadId: string) =>
  Option.getOrUndefined(Record.get(resources.videos, fileUploadId));

export const provideViewerMedia = (store: ViewerContentStore) => {
  const fileOf = (fileUploadId: string) => Record.get(store.resources.files, fileUploadId);

  const fromBackend = (url: string) => resolveBackendUrl(store.backendUrl, url);

  const inlineUrl = ({ fileUploadId }: AttachmentImageOptions) =>
    Option.getOrUndefined(
      Option.map(fileOf(fileUploadId), ({ url }) => fromBackend(assetInlineUrl(url))),
    );

  const download = (fileUploadId: string) =>
    Effect.runPromise(
      Effect.map(fileOf(fileUploadId), (file) => ({
        url: fromBackend(assetDownloadUrl(file.url)),
        fileName: file.name,
        mimeType: file.mimeType,
      })),
    );

  setMediaAdapter({
    variantUrl: ({ fileUploadId, width, format }) =>
      Option.match(fileOf(fileUploadId), {
        onNone: () => "",
        onSome: ({ url }) => fromBackend(assetVariantUrl({ url, width, format })),
      }),
    imageUrl: inlineUrl,
    fileUrl: inlineUrl,
    fileContent: "direct",
    downloads: {
      file: { mutationKey: ["connect-view", "download"], mutationFn: download },
      image: { mutationKey: ["connect-view", "download-image"], mutationFn: download },
    },
  });

  setVideoAdapter({
    useAsset: (args) =>
      fromTanstackQuery(
        store.lookup((resources) => videoOf(resources, args().fileUploadId)),
        {
          transformData: (video) => videoAssetData({ video, backendUrl: store.backendUrl }),
        },
      ),
    usePlayback: (args) =>
      refreshableQuery(
        fromTanstackQuery(
          store.lookup((resources) => videoOf(resources, args().fileUploadId)),
          { transformData: videoPlayback },
        ),
        () => store.refreshVideo(args().fileUploadId),
      ),
    posterSources: (fileUploadId) =>
      videoPosterSources({
        video: videoOf(store.resources, fileUploadId),
        file: Option.getOrUndefined(fileOf(fileUploadId)),
        backendUrl: store.backendUrl,
      }),
    openMoment: ({ assetId, timeMs }) =>
      Option.match(momentPath({ resources: store.resources, assetId, timeMs }), {
        onNone: () => Promise.resolve("unavailable" as const),
        onSome: (path) => store.navigate(path).then(() => "navigated" as const),
      }),
    onOutcome: () => undefined,
  });
};
