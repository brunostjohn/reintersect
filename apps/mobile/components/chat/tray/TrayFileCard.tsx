import type { ReactNode } from "react";
import type { MessageAttachmentView } from "@/components/chat/model/types";
import { Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { fileIcon, fileTypeTag } from "@/components/media/fileKind";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { formatTraySize } from "./traySize";

const TYPE_ICON_SIZE = 24;

const PREVIEW_ASPECT = 16 / 9;

export interface TrayFileCardProps {
  view: MessageAttachmentView;
  title: string;
  label: string;
  preview?: ReactNode;
  onPress: () => void;
}

export const TrayFileCard = ({ view, title, label, preview, onPress }: TrayFileCardProps) => {
  const tag = fileTypeTag({ fileName: view.fileName, mimeType: view.mimeType });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={!view.downloadable}
      onPress={guardMenuPress(onPress)}
      className="w-full gap-1.5 rounded-xl border border-border/70 bg-muted/45 p-1 active:bg-muted/70"
      style={{ borderCurve: "continuous" }}
    >
      <View
        className="items-center justify-center overflow-hidden rounded-lg border border-black/10 bg-background/70 dark:border-white/10"
        style={{ aspectRatio: PREVIEW_ASPECT, borderCurve: "continuous" }}
      >
        <Icon icon={fileIcon(view.mimeType)} size={TYPE_ICON_SIZE} />
        {preview === undefined ? null : (
          <View pointerEvents="none" className="absolute inset-0">
            {preview}
          </View>
        )}
      </View>
      <View className="min-w-0 gap-0.5 px-1.5 pb-1">
        <Text numberOfLines={1} className="font-medium text-[13px] leading-[18px]">
          {title}
        </Text>
        <View className="min-w-0 flex-row items-center gap-1.5">
          {tag === null ? null : (
            <View className="rounded-[5px] bg-muted px-[5px] py-px">
              <Text className="font-bold text-[10px] text-muted-foreground uppercase leading-[14px] tracking-[0.4px]">
                {tag}
              </Text>
            </View>
          )}
          <Text
            numberOfLines={1}
            className="shrink text-[11px] text-muted-foreground leading-4 tabular-nums"
          >
            {formatTraySize(view.fileSize)}
          </Text>
        </View>
      </View>
    </Pressable>
  );
};
