import type { AttachmentTrayItem } from "@/components/chat/model/types";
import type { QuoteMoment, ReplyAtMoment } from "./types";
import { useState } from "react";
import { View } from "react-native";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { captureMobileEvent } from "@/lib/analytics";
import { TrayAlbum } from "./TrayAlbum";
import { TrayFileTile } from "./TrayFileTile";
import { TrayGallery } from "./TrayGallery";
import { TrayVideo } from "./TrayVideo";
import { fileGridRows, TRAY_MAX_WIDTH } from "./trayLayout";
import { splitTray } from "./traySplit";

interface OpenGallery {
  readonly messageId: string;
  readonly fileUploadId: string;
}

export interface AttachmentTrayProps {
  items: ReadonlyArray<AttachmentTrayItem>;
  messageId: string;
  onReplyAtMoment?: ReplyAtMoment;
  onQuoteMoment?: QuoteMoment;
}

export const AttachmentTray = ({
  items,
  messageId,
  onReplyAtMoment,
  onQuoteMoment,
}: AttachmentTrayProps) => {
  const assetHeaders = useAuthHeaders();
  const [gallery, setGallery] = useState<OpenGallery | null>(null);
  const galleryId = gallery?.messageId === messageId ? gallery.fileUploadId : null;
  const tray = splitTray(items);

  if (items.length === 0) return null;

  return (
    <View className="w-full items-start gap-1.5" style={{ maxWidth: TRAY_MAX_WIDTH }}>
      {tray.images.length > 0 ? (
        <TrayAlbum
          views={tray.images}
          messageId={messageId}
          assetHeaders={assetHeaders}
          onOpen={(view) => {
            setGallery({ messageId, fileUploadId: view.fileUploadId });
            captureMobileEvent("image_gallery_opened", {
              image_count: tray.images.length,
              source: "circle_chat",
            });
          }}
        />
      ) : null}
      {tray.videos.map((view) => (
        <TrayVideo
          key={view.fileUploadId}
          view={view}
          messageId={messageId}
          assetHeaders={assetHeaders}
          onReplyAtMoment={onReplyAtMoment}
          onQuoteMoment={onQuoteMoment}
        />
      ))}
      {fileGridRows(tray.tiles).map((row) => (
        <View
          key={row.cells.map((tile) => tile.view.fileUploadId).join(":")}
          className="w-full flex-row gap-1.5"
        >
          {row.cells.map((tile) => (
            <View key={tile.view.fileUploadId} className="min-w-0 flex-1">
              <TrayFileTile tile={tile} messageId={messageId} assetHeaders={assetHeaders} />
            </View>
          ))}
          {row.spacers > 0 ? <View className="flex-1" /> : null}
        </View>
      ))}
      {tray.images.length > 0 ? (
        <TrayGallery
          views={tray.images}
          assetHeaders={assetHeaders}
          openId={galleryId}
          onClose={() => setGallery(null)}
        />
      ) : null}
    </View>
  );
};
