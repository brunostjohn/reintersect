import type { ReactiveQuery } from "@reintersect/tiptap-svelte";
import type { BlockUiAttribution } from "@reintersect/tiptap-svelte/integrationBlocks";
import type { IntegrationInstalledApps } from "./integrationApps.svelte";
import { attachmentVariantUrl, setAppMentionAdapter } from "@reintersect/tiptap-svelte";
import {
  setBlockUiAssetAdapter,
  setIntegrationAppAdapter,
} from "@reintersect/tiptap-svelte/integrationBlocks";
import { Option } from "effect";

const BLOCK_IMAGE_WIDTH = 1536;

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

const blockImageUrl = (assetId: string) =>
  attachmentVariantUrl({ fileUploadId: assetId, width: BLOCK_IMAGE_WIDTH, format: "webp" });

export const provideIntegrationAppData = (apps: IntegrationInstalledApps) => {
  setIntegrationAppAdapter({
    useApp: (args) =>
      attributionQuery(() =>
        Option.getOrUndefined(
          Option.flatMap(Option.fromNullable(args()), ({ appId }) =>
            Option.map(apps.byAppId(appId), ({ name, iconUrl }) => ({ name, iconUrl })),
          ),
        ),
      ),
  });
  setBlockUiAssetAdapter({ imageUrl: blockImageUrl });
  setAppMentionAdapter({
    appOf: (installId) =>
      Option.getOrUndefined(
        Option.map(apps.byInstallId(installId), ({ name, iconUrl }) => ({ name, iconUrl })),
      ),
  });
};
