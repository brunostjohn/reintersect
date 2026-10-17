import type { ChatComposerAttachment } from "./chatAttachmentQueue";
import { m } from "@reintersect/copy/messages";
import { formatFileSize } from "@reintersect/tiptap/isomorphic";
import { cn, RemoteImage, Text } from "@reintersect/ui-react-native";
import { FileText, RefreshCw, X } from "lucide-react-native";
import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { fileIcon, fileTypeTag } from "@/components/media/fileKind";
import { Icon } from "@/components/native/Icon";
import { PRESENCE_EASE, PRESENCE_MS } from "@/components/native/presenceMotion";
import { UploadPulse } from "./UploadPulse";

const TILE_SHAPE = { borderCurve: "continuous" } as const;
const PENDING_OPACITY = 0.6;
const IMAGE_FILL = { height: "100%", width: "100%" } as const;

interface TileProps {
  readonly attachment: ChatComposerAttachment;
  readonly onRetry: () => void;
}

const tileTitle = ({ fileName, status }: ChatComposerAttachment) => {
  if (status === "failed") return m.circle_chat_composer_attachment_failed_title({ fileName });
  if (status === "queued" || status === "uploading") {
    return m.circle_chat_composer_attachment_uploading_title({ fileName });
  }

  return fileName;
};

const isWorking = ({ status }: ChatComposerAttachment) =>
  status === "queued" || status === "uploading";

const RetryButton = ({ attachment, onRetry, overlay }: TileProps & { overlay: boolean }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={m.circle_chat_composer_retry_attachment({ fileName: attachment.fileName })}
    hitSlop={8}
    onPress={onRetry}
    className={cn(
      "size-8 items-center justify-center rounded-full",
      overlay ? "size-7 bg-background/85 active:bg-background" : "active:bg-muted",
    )}
  >
    <Icon icon={RefreshCw} size={14} tone={overlay ? "label" : "secondary"} />
  </Pressable>
);

const useUploadedOpacity = (uploaded: boolean) => {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(uploaded ? 1 : PENDING_OPACITY);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  useEffect(() => {
    const target = uploaded ? 1 : PENDING_OPACITY;

    opacity.set(
      reduceMotion ? target : withTiming(target, { duration: PRESENCE_MS, easing: PRESENCE_EASE }),
    );
  }, [opacity, reduceMotion, uploaded]);

  return style;
};

const ImageTile = ({ attachment, onRetry }: TileProps) => {
  const uploadedStyle = useUploadedOpacity(attachment.status === "uploaded");

  return (
    <View
      accessibilityLabel={tileTitle(attachment)}
      className={cn(
        "size-16 overflow-hidden rounded-xl border bg-muted/45",
        attachment.status === "failed" ? "border-destructive/60" : "border-border/70",
      )}
      style={TILE_SHAPE}
    >
      <Animated.View style={[StyleSheet.absoluteFill, uploadedStyle]}>
        <RemoteImage source={{ uri: attachment.uri }} contentFit="cover" style={IMAGE_FILL} />
      </Animated.View>
      {isWorking(attachment) ? <UploadPulse /> : null}
      {attachment.status === "failed" ? (
        <View className="absolute inset-0 items-center justify-center">
          <RetryButton attachment={attachment} onRetry={onRetry} overlay />
        </View>
      ) : null}
    </View>
  );
};

const fileDetail = (attachment: ChatComposerAttachment) => {
  if (attachment.status === "failed") return m.common_status_upload_failed();
  if (attachment.kind === "longText") {
    return `${m.circle_chat_composer_pasted_text()} · ${m.circle_chat_composer_pasted_text_lines({ count: attachment.lineCount ?? 1 })}`;
  }

  return formatFileSize(attachment.fileSize);
};

const FileTile = ({ attachment, onRetry }: TileProps) => {
  const longText = attachment.kind === "longText";
  const name = longText
    ? attachment.excerpt || m.circle_chat_composer_pasted_text()
    : attachment.fileName;
  const typeTag = longText ? null : fileTypeTag(attachment);

  return (
    <View
      accessibilityLabel={tileTitle(attachment)}
      className={cn(
        "h-16 w-56 flex-row items-center gap-2.5 overflow-hidden rounded-xl border bg-muted/45 py-2 pr-2 pl-3",
        attachment.status === "failed" ? "border-destructive/60" : "border-border/70",
      )}
      style={TILE_SHAPE}
    >
      <View className="size-9 items-center justify-center rounded-lg bg-background/70">
        <Icon icon={longText ? FileText : fileIcon(attachment.mimeType)} size={16} />
      </View>
      <View className="min-w-0 flex-1">
        <View className="min-w-0 flex-row items-center gap-1.5">
          <Text className="shrink font-medium text-[13px]" numberOfLines={1}>
            {name}
          </Text>
          {typeTag === null ? null : (
            <View className="rounded bg-muted px-1 py-px">
              <Text className="font-semibold text-[10px] text-muted-foreground">{typeTag}</Text>
            </View>
          )}
        </View>
        <Text
          className={cn(
            "text-[11px] tabular-nums",
            attachment.status === "failed" ? "text-destructive" : "text-muted-foreground",
          )}
          numberOfLines={1}
        >
          {fileDetail(attachment)}
        </Text>
      </View>
      {attachment.status === "failed" ? (
        <RetryButton attachment={attachment} onRetry={onRetry} overlay={false} />
      ) : null}
      {isWorking(attachment) ? <UploadPulse /> : null}
    </View>
  );
};

export interface ChatAttachmentTileProps extends TileProps {
  readonly onRemove: () => void;
}

export const ChatAttachmentTile = ({ attachment, onRetry, onRemove }: ChatAttachmentTileProps) => (
  <View className="relative">
    {attachment.kind === "image" ? (
      <ImageTile attachment={attachment} onRetry={onRetry} />
    ) : (
      <FileTile attachment={attachment} onRetry={onRetry} />
    )}
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={m.circle_chat_composer_remove_attachment({
        fileName: attachment.fileName,
      })}
      hitSlop={12}
      onPress={onRemove}
      className="absolute -top-1.5 -right-1.5 size-5 items-center justify-center rounded-full bg-primary active:opacity-70"
    >
      <Icon icon={X} size={12} tone="onTint" strokeWidth={2.5} />
    </Pressable>
  </View>
);
