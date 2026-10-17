import type { FileAttachment } from "@/hooks/useFileAttachments";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { FileIcon, RotateCw, X } from "lucide-react-native";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { Presence } from "@/components/native/Presence";

export interface AgentPromptAttachmentsProps {
  files: readonly FileAttachment[];
  disabled: boolean;
  onRemove: (localId: string) => void;
  onRetry: (localId: string) => void;
}

interface FileStatusProps {
  readonly file: FileAttachment;
  readonly disabled: boolean;
  readonly onRetry: (localId: string) => void;
}

const FileStatus = ({ file, disabled, onRetry }: FileStatusProps) => {
  if (file.status === "uploading") return <ActivityIndicator size="small" />;
  if (file.status === "error") {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={m.agents_attachment_rail_retry({ fileName: file.name })}
        disabled={disabled}
        hitSlop={8}
        onPress={() => onRetry(file.localId)}
        className="active:opacity-50"
      >
        <Icon icon={RotateCw} size={14} tone="destructive" />
      </Pressable>
    );
  }
  return <Icon icon={FileIcon} size={14} tone="secondary" />;
};

export const AgentPromptAttachments = ({
  files,
  disabled,
  onRemove,
  onRetry,
}: AgentPromptAttachmentsProps) => (
  <Presence value={files.length > 0 ? files : null}>
    {(shown) => (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-1.5 px-1 pt-1"
      >
        {shown.map((file) => (
          <View
            key={file.localId}
            className="h-9 max-w-56 flex-row items-center gap-1.5 rounded-full bg-muted pr-1 pl-3"
          >
            <FileStatus file={file} disabled={disabled} onRetry={onRetry} />
            <Text numberOfLines={1} className="shrink text-footnote">
              {file.name}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={m.agents_attachment_rail_remove({ fileName: file.name })}
              accessibilityState={{ disabled }}
              disabled={disabled}
              hitSlop={8}
              onPress={() => onRemove(file.localId)}
              className="size-7 items-center justify-center rounded-full active:opacity-50"
            >
              <Icon icon={X} size={12} tone="secondary" strokeWidth={2.5} />
            </Pressable>
          </View>
        ))}
      </ScrollView>
    )}
  </Presence>
);
