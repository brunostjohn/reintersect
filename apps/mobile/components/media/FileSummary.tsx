import type { FileActions } from "./types";
import { m } from "@reintersect/copy/messages";
import { formatFileSize } from "@reintersect/tiptap/isomorphic";
import { Button, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { fileIcon, fileTypeTag } from "./fileKind";

const FILE_ICON_SIZE = 72;

export interface FileSummaryProps {
  fileName: string;
  mimeType: string;
  size: number | undefined;
  previewFailed: boolean;
  actions: FileActions;
}

export const FileSummary = ({
  fileName,
  mimeType,
  size,
  previewFailed,
  actions,
}: FileSummaryProps) => {
  const typeTag = fileTypeTag({ fileName, mimeType });

  return (
    <View className="flex-1 items-center justify-center gap-5 px-8">
      <Icon icon={fileIcon(mimeType)} size={FILE_ICON_SIZE} tone="secondary" strokeWidth={1.25} />
      <View className="items-center gap-2">
        <Text className="text-center font-semibold text-title3" numberOfLines={3}>
          {fileName}
        </Text>
        <View className="flex-row items-center gap-2">
          {size === undefined ? null : (
            <Text className="text-muted-foreground text-subhead tabular-nums">
              {formatFileSize(size)}
            </Text>
          )}
          {typeTag === null ? null : (
            <View className="rounded-md bg-muted px-1.5 py-0.5">
              <Text className="font-semibold text-caption1 text-muted-foreground">{typeTag}</Text>
            </View>
          )}
        </View>
        {previewFailed ? (
          <Text className="text-center text-footnote text-muted-foreground">
            {m.mobile_file_preview_unavailable()}
          </Text>
        ) : null}
      </View>
      <View className="w-full max-w-72 gap-3 pt-2">
        <Button onPress={actions.openInBrowser}>
          <Text>{m.common_actions_open()}</Text>
        </Button>
      </View>
    </View>
  );
};
