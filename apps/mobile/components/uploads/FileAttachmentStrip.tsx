import type { FileAttachment } from "@/hooks/useFileAttachments";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Paperclip, RotateCw, TriangleAlert, X } from "lucide-react-native";
import { useMemo } from "react";
import { ActivityIndicator, Pressable, useWindowDimensions, View } from "react-native";
import { Icon } from "@/components/native/Icon";

const CHIP_MIN_HEIGHT = 44;

const CHIP_LINE_HEIGHT = 20;

const STRIP_PADDING_VERTICAL = 8;

const STRIP_PADDING = { paddingHorizontal: 4, paddingVertical: STRIP_PADDING_VERTICAL };

const CHIP_SPACING = { gap: 8 } as const;

const CHIP_WIDTH_ESTIMATE = 160;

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
  const { fontScale } = useWindowDimensions();
  const chipInputs = useMemo(
    () => ({ disabled, onRemove, onRetry }),
    [disabled, onRemove, onRetry],
  );
  const stripStyle = useMemo(
    () => ({
      height:
        Math.max(CHIP_MIN_HEIGHT, Math.ceil(CHIP_LINE_HEIGHT * fontScale)) +
        STRIP_PADDING_VERTICAL * 2,
    }),
    [fontScale],
  );

  if (!files.length) return null;

  return (
    <LegendList
      horizontal
      data={files}
      extraData={chipInputs}
      keyExtractor={(file) => file.localId}
      estimatedItemSize={CHIP_WIDTH_ESTIMATE}
      recycleItems
      showsHorizontalScrollIndicator={false}
      style={stripStyle}
      contentContainerStyle={STRIP_PADDING}
      columnWrapperStyle={CHIP_SPACING}
      renderItem={({ item: file }) => (
        <View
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
      )}
    />
  );
};
