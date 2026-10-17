import type { MessageAttachmentView } from "@/components/chat/model/types";
import type { GalleryImage } from "@/components/media/types";
import type { AssetHeaders } from "./trayImageSource";
import { ATTACHMENT_MAX_WIDTH } from "@reintersect/effect/imageVariants";
import { Array, Option } from "effect";
import { MediaGallery } from "@/components/media/LightboxContent";
import { trayImageSource } from "./trayImageSource";

export interface TrayGalleryProps {
  views: ReadonlyArray<MessageAttachmentView>;
  assetHeaders: AssetHeaders;
  openId: string | null;
  onClose: () => void;
}

export const TrayGallery = ({ views, assetHeaders, openId, onClose }: TrayGalleryProps) => {
  if (openId === null) return null;

  const images = Array.filterMap(views, (view) =>
    Option.map(
      Option.fromNullable(trayImageSource({ view, width: ATTACHMENT_MAX_WIDTH, assetHeaders })),
      (source): GalleryImage => ({
        ...source,
        key: view.fileUploadId,
        fileId: view.fileUploadId,
        blurhash: view.blurhash,
        alt: view.fileName,
      }),
    ),
  );
  const openIndex = Array.findFirstIndex(images, (image) => image.key === openId);

  return <MediaGallery images={images} openIndex={Option.getOrNull(openIndex)} onClose={onClose} />;
};
