import type { MessageAttachmentView } from "@/components/chat/model/types";
import { resolveImageSource, THUMBNAIL_IMAGE_WIDTH } from "@reintersect/tiptap/react-native";
import { API_URL } from "@/lib/constants";

export type AssetHeaders = Record<string, string>;

type AssetView = Pick<MessageAttachmentView, "fileUploadId" | "fileName" | "downloadable">;

interface TrayImageSourceOptions {
  readonly view: AssetView;
  readonly width: number;
  readonly assetHeaders: AssetHeaders;
}

export const trayImageSource = ({ view, width, assetHeaders }: TrayImageSourceOptions) =>
  view.downloadable
    ? resolveImageSource({
        src: view.fileUploadId,
        title: view.fileName,
        width,
        assetBaseUrl: API_URL,
        assetHeaders,
      })
    : undefined;

export const trayThumbnail = (view: AssetView, assetHeaders: AssetHeaders) =>
  trayImageSource({ view, width: THUMBNAIL_IMAGE_WIDTH, assetHeaders });
