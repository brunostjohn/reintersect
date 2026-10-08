import type { ReactNode } from "react";
import type { ListRowProps } from "@/components/native/ListRow";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";

const TITLE_TONE = {
  destructive: "text-destructive",
  label: "text-foreground",
  secondary: "text-muted-foreground",
  tint: "text-primary",
};

export interface SettingsItemProps extends ListRowProps {
  subtitleLines?: number;
  titleAccessory?: ReactNode;
}

export const SettingsItem = ({
  title,
  subtitle,
  leading,
  leadingWidth = 28,
  trailing,
  chevron = false,
  emphasized = false,
  tone = "label",
  separator = false,
  size = "compact",
  titleLines = 1,
  subtitleLines = 2,
  titleAccessory,
  onPress,
  testID,
  accessibilityLabel,
  accessibilityHint,
}: SettingsItemProps) => (
  <Pressable
    testID={testID}
    onPress={onPress}
    disabled={onPress === undefined}
    accessibilityRole={onPress === undefined ? undefined : "button"}
    accessibilityLabel={accessibilityLabel ?? title}
    accessibilityHint={accessibilityHint}
    className={cn(
      "flex-row items-center gap-3 px-4 active:bg-muted",
      size === "regular" ? "min-h-14" : "min-h-12",
    )}
  >
    {leading === undefined ? null : (
      <View className="items-center justify-center" style={{ width: leadingWidth }}>
        {leading}
      </View>
    )}
    <View className={cn("min-w-0 flex-1", subtitle === undefined ? "py-3" : "py-3.5")}>
      <View className={cn(titleAccessory !== undefined && "flex-row items-center gap-2")}>
        <Text
          numberOfLines={titleLines}
          className={cn(
            "shrink text-sm",
            TITLE_TONE[tone],
            emphasized ? "font-semibold" : "font-medium",
          )}
        >
          {title}
        </Text>
        {titleAccessory}
      </View>
      {subtitle === undefined ? null : (
        <Text
          numberOfLines={subtitleLines}
          className="mt-px text-[13px] text-muted-foreground leading-[18px]"
        >
          {subtitle}
        </Text>
      )}
    </View>
    {trailing}
    {chevron ? <Icon icon={ChevronRight} size={16} tone="secondary" /> : null}
    {separator ? (
      <View pointerEvents="none" className="absolute right-0 bottom-0 left-0 h-px bg-border" />
    ) : null}
  </Pressable>
);
