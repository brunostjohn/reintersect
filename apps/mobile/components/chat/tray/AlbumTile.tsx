import type { MessageAttachmentView } from "@/components/chat/model/types";
import type { AssetHeaders } from "./trayImageSource";
import { m } from "@reintersect/copy/messages";
import { RemoteImage, Text } from "@reintersect/ui-react-native";
import { ImageOff } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { trayThumbnail } from "./trayImageSource";

const FADE_IN = { duration: 200, timing: "ease-out" } as const;

export interface AlbumTileProps {
  view: MessageAttachmentView;
  messageId: string;
  assetHeaders: AssetHeaders;
  overflow: number;
  onPress: () => void;
}

export const AlbumTile = ({ view, messageId, assetHeaders, overflow, onPress }: AlbumTileProps) => {
  const source = trayThumbnail(view, assetHeaders);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const failed = source !== undefined && source.uri === failedUri;
  const label =
    overflow > 0
      ? m.circle_chat_stream_album_overflow_label({ count: overflow })
      : m.circle_chat_stream_album_view({ fileName: view.fileName });

  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={label}
      disabled={source === undefined}
      onPress={guardMenuPress(onPress)}
      className="flex-1 overflow-hidden bg-muted/45 active:opacity-80"
    >
      {failed ? (
        <View className="flex-1 items-center justify-center">
          <Icon icon={ImageOff} size={20} />
        </View>
      ) : (
        <RemoteImage
          source={source}
          placeholder={view.blurhash ? { blurhash: view.blurhash } : undefined}
          alt={view.fileName}
          recyclingKey={`${messageId}:${view.fileUploadId}`}
          contentFit="cover"
          transition={FADE_IN}
          onError={() => setFailedUri(source?.uri ?? null)}
          style={StyleSheet.absoluteFill}
        />
      )}
      {overflow > 0 ? (
        <View
          pointerEvents="none"
          className="absolute inset-0 items-center justify-center bg-black/50"
        >
          <Text className="font-semibold text-lg text-white tabular-nums">
            {m.circle_chat_stream_album_overflow({ count: overflow })}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
};
