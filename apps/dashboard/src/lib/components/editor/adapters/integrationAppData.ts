import type { ReactiveQuery } from "@reintersect/tiptap-svelte";
import type { BlockUiAttribution } from "@reintersect/tiptap-svelte/integrationBlocks";
import type { IntegrationInstalledApps } from "./integrationApps.svelte";
import {
  attachmentThumbUrl,
  attachmentVariantUrl,
  buildAttachmentPictureSources,
  setAppMentionAdapter,
} from "@reintersect/tiptap-svelte";
import {
  setBlockUiAssetAdapter,
  setIntegrationAppAdapter,
} from "@reintersect/tiptap-svelte/integrationBlocks";
import { Option } from "effect";

const attributionQuery = (read: () => BlockUiAttribution | undefined) =>
  ({
    get current() {
      return read();
    },
    get status() {
      return read() === undefined ? "notFound" : "complete";
    },
    stale: false,
    error: undefined,
    details: { source: "static" },
  }) satisfies ReactiveQuery<BlockUiAttribution>;

export const provideIntegrationAppData = (apps: IntegrationInstalledApps) => {
  setIntegrationAppAdapter({
    useApp: (args) =>
      attributionQuery(() =>
        Option.getOrUndefined(
          Option.flatMap(Option.fromNullable(args()), ({ appId }) =>
            Option.map(apps.byAppId(appId), ({ name, iconUrl, iconSrcset, system }) => ({
              name,
              iconUrl,
              iconSrcset,
              system,
            })),
          ),
        ),
      ),
  });
  setBlockUiAssetAdapter({
    imageUrl: (assetId) => attachmentThumbUrl({ fileUploadId: assetId }),
    imageSources: ({ assetId, width, sizes }) =>
      buildAttachmentPictureSources({
        variantUrl: attachmentVariantUrl,
        fileUploadId: assetId,
        width,
        sizes,
      }),
  });
  setAppMentionAdapter({
    appOf: (installId) =>
      Option.getOrUndefined(
        Option.map(apps.byInstallId(installId), ({ name, iconUrl, iconSrcset }) => ({
          name,
          iconUrl,
          iconSrcset,
        })),
      ),
  });
};
