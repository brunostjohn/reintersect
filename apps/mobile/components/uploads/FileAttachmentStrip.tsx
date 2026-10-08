import type { FileAttachment } from "@/hooks/useFileAttachments";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Paperclip, RotateCw, TriangleAlert, X } from "lucide-react-native";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { Icon } from "@/components/native/Icon";

interface FileAttachmentStripProps {
  files: FileAttachment[];
  onRemove: (localId: string) => void;
  onRetry?: (localId: string) => void;
  disabled?: boolean;
}

export const FileAttachmentStrip = ({
  files,
  onRemove,
  onRetry,
  disabled = false,
}: FileAttachmentStripProps) => {
  if (!files.length) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-2 px-1 py-2"
    >
      {files.map((file) => (
        <View
          key={file.localId}
          className="min-h-11 max-w-56 flex-row items-center gap-2 rounded-[12px] bg-muted pl-3"
          style={{ borderCurve: "continuous" }}
        >
          <Icon icon={Paperclip} size={16} />
          <Text className="min-w-0 flex-1 text-sm" numberOfLines={1}>
            {file.name}
          </Text>
          {file.status === "uploading" ? <ActivityIndicator size="small" /> : null}
          {file.status === "error" && onRetry === undefined ? (
            <Icon icon={TriangleAlert} size={16} tone="destructive" />
          ) : null}
          {file.status === "error" && onRetry !== undefined ? (
            <Pressable
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={m.editor_upload_retry()}
              hitSlop={6}
              onPress={() => onRetry(file.localId)}
              className="min-h-11 min-w-8 items-center justify-center active:opacity-60"
            >
              <Icon icon={RotateCw} size={16} tone="destructive" />
            </Pressable>
          ) : null}
          <Pressable
            disabled={disabled}
            accessibilityState={{ disabled }}
            accessibilityRole="button"
            accessibilityLabel={m.mobile_files_remove({ name: file.name })}
            hitSlop={10}
            onPress={() => onRemove(file.localId)}
            className="min-h-11 min-w-11 items-center justify-center"
          >
            <Icon icon={X} size={16} />
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
};
