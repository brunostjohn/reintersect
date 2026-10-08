import type { ReactNode } from "react";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";

const PADDING = 16;
const GAP = 12;
const SEPARATOR_HEIGHT = 1;

export interface ListRowProps {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  leadingWidth?: number;
  trailing?: ReactNode;
  chevron?: boolean;
  emphasized?: boolean;
  tone?: "label" | "secondary" | "tint" | "destructive";
  separator?: boolean;
  size?: "compact" | "regular";
  titleLines?: number;
  subtitleLines?: number;
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

const TITLE_TONE = {
  destructive: "text-destructive",
  label: "text-foreground",
  secondary: "text-muted-foreground",
  tint: "text-primary",
};

export const ListRow = ({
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
  titleLines = 2,
  subtitleLines = 2,
  onPress,
  testID,
  accessibilityLabel,
  accessibilityHint,
}: ListRowProps) => {
  const separatorInset = leading === undefined ? PADDING : PADDING + leadingWidth + GAP;

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={onPress === undefined}
      accessibilityRole={onPress === undefined ? undefined : "button"}
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      className={cn(
        "flex-row items-center bg-transparent px-4 active:bg-accent",
        size === "regular" ? "min-h-[52px]" : "min-h-11",
      )}
      style={{ gap: GAP }}
    >
      {leading === undefined ? null : (
        <View className="items-center justify-center" style={{ width: leadingWidth }}>
          {leading}
        </View>
      )}
      <View className={cn("min-w-0 flex-1", subtitle === undefined ? "py-[11px]" : "py-2")}>
        <Text
          numberOfLines={titleLines}
          className={cn("text-body", TITLE_TONE[tone], emphasized && "font-semibold")}
        >
          {title}
        </Text>
        {subtitle === undefined ? null : (
          <Text numberOfLines={subtitleLines} className="text-muted-foreground text-subhead">
            {subtitle}
          </Text>
        )}
      </View>
      {trailing}
      {chevron ? <Icon icon={ChevronRight} size={16} tone="tertiary" /> : null}
      {separator ? (
        <View
          pointerEvents="none"
          className="absolute right-0 bottom-0 bg-border"
          style={{ height: SEPARATOR_HEIGHT, left: separatorInset }}
        />
      ) : null}
    </Pressable>
  );
};
