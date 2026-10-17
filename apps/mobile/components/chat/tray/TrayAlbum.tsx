import type { MessageAttachmentView } from "@/components/chat/model/types";
import type { AssetHeaders } from "./trayImageSource";
import { cn } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { AlbumTile } from "./AlbumTile";
import { ALBUM_GUTTER, albumGrid, crossDirection, singleFrame } from "./trayLayout";

const ALBUM_FRAME = "overflow-hidden rounded-xl border border-border/70 bg-border/70";

export interface TrayAlbumProps {
  views: ReadonlyArray<MessageAttachmentView>;
  messageId: string;
  assetHeaders: AssetHeaders;
  onOpen: (view: MessageAttachmentView) => void;
}

export const TrayAlbum = ({ views, messageId, assetHeaders, onOpen }: TrayAlbumProps) => {
  const album = albumGrid(views);
  const [first] = views;

  if (first === undefined) return null;

  if (album.shape === "single") {
    const frame = singleFrame(first);

    return (
      <View
        className={ALBUM_FRAME}
        style={{
          aspectRatio: frame.aspectRatio,
          borderCurve: "continuous",
          maxWidth: frame.maxWidth,
          width: "100%",
        }}
      >
        <AlbumTile
          view={first}
          messageId={messageId}
          assetHeaders={assetHeaders}
          overflow={0}
          onPress={() => onOpen(first)}
        />
      </View>
    );
  }

  return (
    <View
      className={cn("w-full", ALBUM_FRAME)}
      style={{
        aspectRatio: album.aspectRatio,
        borderCurve: "continuous",
        flexDirection: album.direction,
        gap: ALBUM_GUTTER,
      }}
    >
      {album.groups.map((group) => (
        <View
          key={group.map(({ item }) => item.fileUploadId).join(":")}
          className="flex-1"
          style={{ flexDirection: crossDirection(album.direction), gap: ALBUM_GUTTER }}
        >
          {group.map(({ item, overflow }) => (
            <AlbumTile
              key={item.fileUploadId}
              view={item}
              messageId={messageId}
              assetHeaders={assetHeaders}
              overflow={overflow}
              onPress={() => onOpen(item)}
            />
          ))}
        </View>
      ))}
    </View>
  );
};
