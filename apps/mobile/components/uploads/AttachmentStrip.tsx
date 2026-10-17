import type { ImageAttachment } from "@/hooks/useImageAttachments";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { RemoteImage } from "@reintersect/ui-react-native";
import { RotateCw, TriangleAlert } from "lucide-react-native";
import { useMemo } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { RemoveBadge } from "./RemoveBadge";

const TILE_SIZE = 80;
const STRIP_PADDING_VERTICAL = 8;
const STRIP_STYLE = { flexGrow: 0, height: TILE_SIZE + STRIP_PADDING_VERTICAL * 2 };
const STRIP_PADDING = { paddingHorizontal: 4, paddingVertical: STRIP_PADDING_VERTICAL };
const TILE_SPACING = { gap: 8 } as const;

const tileWidth = () => TILE_SIZE;

export interface AttachmentStripProps {
  attachments: ImageAttachment[];
  onRemove: (localId: string) => void;
  onRetry?: (localId: string) => void;
  disabled?: boolean;
}

export const AttachmentStrip = ({
  attachments,
  onRemove,
  onRetry,
  disabled = false,
}: AttachmentStripProps) => {
  const tileInputs = useMemo(
    () => ({ disabled, onRemove, onRetry }),
    [disabled, onRemove, onRetry],
  );

  if (!attachments.length) return null;

  return (
    <LegendList
      horizontal
      style={STRIP_STYLE}
      data={attachments}
      extraData={tileInputs}
      keyExtractor={(attachment) => attachment.localId}
      getFixedItemSize={tileWidth}
      recycleItems
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={STRIP_PADDING}
      columnWrapperStyle={TILE_SPACING}
      renderItem={({ item: attachment }) => (
        <View className="relative">
          <Pressable
            disabled={disabled || attachment.status !== "error" || onRetry === undefined}
            onPress={() => onRetry?.(attachment.localId)}
            accessibilityRole={attachment.status === "error" ? "button" : "image"}
            accessibilityLabel={
              attachment.status === "error" ? m.editor_upload_retry() : attachment.fileName
            }
            className="size-20 overflow-hidden rounded-[12px] bg-muted active:opacity-80"
            style={{ borderCurve: "continuous" }}
          >
            <RemoteImage
              source={{ uri: attachment.uri }}
              recyclingKey={attachment.localId}
              contentFit="cover"
              style={{ height: "100%", width: "100%" }}
            />
            {attachment.status === "uploading" ? (
              <View className="absolute inset-0 items-center justify-center bg-black/40">
                <ActivityIndicator color="white" />
              </View>
            ) : null}
            {attachment.status === "error" ? (
              <View className="absolute inset-0 items-center justify-center bg-destructive/60">
                <Icon icon={onRetry ? RotateCw : TriangleAlert} size={20} color="white" />
              </View>
            ) : null}
          </Pressable>
          <Pressable
            disabled={disabled}
            accessibilityState={{ disabled }}
            onPress={() => onRemove(attachment.localId)}
            className="absolute top-0 right-0 size-11 items-end justify-start p-1 active:opacity-70"
            accessibilityLabel={m.ui_attachment_remove_attachment()}
            accessibilityRole="button"
          >
            <RemoveBadge />
          </Pressable>
        </View>
      )}
    />
  );
};
