import type { ImageAttachment } from "@/hooks/useImageAttachments";
import { m } from "@reintersect/copy/messages";
import { cn } from "@reintersect/ui-react-native";
import { Image } from "expo-image";
import { RotateCw, TriangleAlert } from "lucide-react-native";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { RemoveBadge } from "./RemoveBadge";

export interface AttachmentStripProps {
  attachments: ImageAttachment[];
  onRemove: (localId: string) => void;
  onRetry?: (localId: string) => void;
  className?: string;
  disabled?: boolean;
}

export const AttachmentStrip = ({
  attachments,
  onRemove,
  onRetry,
  className,
  disabled = false,
}: AttachmentStripProps) => {
  if (!attachments.length) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      className={cn("grow-0", className)}
      contentContainerClassName="gap-2 px-1 py-2"
    >
      {attachments.map((attachment) => (
        <View key={attachment.localId} className="relative">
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
            <Image
              source={{ uri: attachment.uri }}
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
      ))}
    </ScrollView>
  );
};
