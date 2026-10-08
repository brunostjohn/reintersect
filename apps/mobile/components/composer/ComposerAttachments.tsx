import type { JSONContent } from "@tiptap/core";
import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type { FileAttachment } from "@/hooks/useFileAttachments";
import type { ImageAttachment } from "@/hooks/useImageAttachments";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Image } from "expo-image";
import { FileIcon, Paperclip, RotateCw } from "lucide-react-native";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { RemoveBadge } from "@/components/uploads/RemoveBadge";

const TILE_STYLE = { borderCurve: "continuous" } as const;

interface RemovableTileProps {
  readonly accessibilityLabel: string;
  readonly disabled: boolean;
  readonly onRemove: () => void;
  readonly children: ReactNode;
}

const RemovableTile = ({
  accessibilityLabel,
  disabled,
  onRemove,
  children,
}: RemovableTileProps) => (
  <View className="pt-2 pr-2">
    {children}
    <Pressable
      disabled={disabled}
      onPress={onRemove}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      className="absolute top-0 right-0 size-6 items-center justify-center active:opacity-70"
    >
      <RemoveBadge />
    </Pressable>
  </View>
);

interface RetryProps {
  readonly failed: boolean;
  readonly onRetry: () => void;
  readonly children: ReactNode;
  readonly className: string;
}

const RetryPressable = ({ failed, onRetry, children, className }: RetryProps) => (
  <Pressable
    disabled={!failed}
    onPress={onRetry}
    accessibilityRole={failed ? "button" : undefined}
    accessibilityLabel={failed ? m.editor_upload_retry() : undefined}
    className={className}
    style={TILE_STYLE}
  >
    {children}
  </Pressable>
);

interface FileTileProps {
  readonly name: string;
  readonly icon: LucideIcon;
  readonly status?: FileAttachment["status"];
  readonly onRetry?: () => void;
}

const FileTile = ({ name, icon, status, onRetry = () => undefined }: FileTileProps) => (
  <RetryPressable
    failed={status === "error"}
    onRetry={onRetry}
    className="h-16 w-44 flex-row items-center gap-2 rounded-xl bg-muted px-3 active:opacity-80"
  >
    {status === "uploading" ? <ActivityIndicator size="small" /> : null}
    {status === "error" ? <Icon icon={RotateCw} size={18} tone="destructive" /> : null}
    {status === undefined || status === "uploaded" ? (
      <Icon icon={icon} size={18} tone="secondary" />
    ) : null}
    <Text className="min-w-0 flex-1 text-footnote" numberOfLines={2}>
      {name}
    </Text>
  </RetryPressable>
);

interface ImageTileProps {
  readonly attachment: ImageAttachment;
  readonly onRetry: () => void;
}

const ImageTile = ({ attachment, onRetry }: ImageTileProps) => (
  <RetryPressable
    failed={attachment.status === "error"}
    onRetry={onRetry}
    className="size-16 overflow-hidden rounded-xl bg-muted active:opacity-80"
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
        <Icon icon={RotateCw} size={20} color="white" />
      </View>
    ) : null}
  </RetryPressable>
);

const trailingName = (attachment: JSONContent) => {
  const title = attachment.attrs?.title;
  return typeof title === "string" && title ? title : m.mobile_files_attachment();
};

export interface ComposerAttachmentsProps {
  readonly images: readonly ImageAttachment[];
  readonly files: readonly FileAttachment[];
  readonly trailing: readonly JSONContent[];
  readonly disabled: boolean;
  readonly onRemoveImage: (localId: string) => void;
  readonly onRemoveFile: (localId: string) => void;
  readonly onRemoveTrailing: (index: number) => void;
  readonly onRetryImage: (localId: string) => void;
  readonly onRetryFile: (localId: string) => void;
}

export const ComposerAttachments = ({
  images,
  files,
  trailing,
  disabled,
  onRemoveImage,
  onRemoveFile,
  onRemoveTrailing,
  onRetryImage,
  onRetryFile,
}: ComposerAttachmentsProps) => (
  <ScrollView
    horizontal
    keyboardShouldPersistTaps="always"
    showsHorizontalScrollIndicator={false}
    contentContainerClassName="gap-1.5 px-2 pt-1 pb-2"
  >
    {trailing.map((attachment, index) => (
      <RemovableTile
        // biome-ignore lint/suspicious/noArrayIndexKey: trailing attachment nodes have no stable ID before persistence
        key={`${attachment.attrs?.id ?? attachment.type}-${index}`}
        accessibilityLabel={m.mobile_files_remove({ name: trailingName(attachment) })}
        disabled={disabled}
        onRemove={() => onRemoveTrailing(index)}
      >
        <FileTile name={trailingName(attachment)} icon={Paperclip} />
      </RemovableTile>
    ))}
    {images.map((attachment) => (
      <RemovableTile
        key={attachment.localId}
        accessibilityLabel={m.ui_attachment_remove_attachment()}
        disabled={disabled}
        onRemove={() => onRemoveImage(attachment.localId)}
      >
        <ImageTile attachment={attachment} onRetry={() => onRetryImage(attachment.localId)} />
      </RemovableTile>
    ))}
    {files.map((file) => (
      <RemovableTile
        key={file.localId}
        accessibilityLabel={m.mobile_files_remove({ name: file.name })}
        disabled={disabled}
        onRemove={() => onRemoveFile(file.localId)}
      >
        <FileTile
          name={file.name}
          icon={FileIcon}
          status={file.status}
          onRetry={() => onRetryFile(file.localId)}
        />
      </RemovableTile>
    ))}
  </ScrollView>
);
