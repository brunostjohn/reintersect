import type { ReactNode } from "react";
import type { AccessibilityRole } from "react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { useBlockFrame, usePressGuard, useTiptapContentOptions } from "./context";
import { ContentIcon } from "./symbol";

export interface ContentCardProps {
  title: string;
  titleClassName?: string;
  subtitle?: string;
  subtitleClassName?: string;
  subtitleNumberOfLines?: number;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  accessibilityRole?: AccessibilityRole;
  followSurface?: boolean;
}

export const ContentCard = ({
  title,
  titleClassName,
  subtitle,
  subtitleClassName,
  subtitleNumberOfLines = 1,
  leading,
  trailing,
  onPress,
  accessibilityRole = "button",
  followSurface = false,
}: ContentCardProps) => {
  const { surface } = useTiptapContentOptions();
  const guard = usePressGuard();
  const frame = useBlockFrame();
  const framed = followSurface && surface === "thread";

  return (
    <Pressable
      className={cn(
        "my-1.5 min-h-11 flex-row items-center gap-3 rounded-2xl p-3.5 active:opacity-70",
        framed ? cn("border", frame.edge, frame.fill) : "bg-muted",
      )}
      onPress={onPress && guard(onPress)}
      disabled={!onPress}
      accessibilityRole={onPress ? accessibilityRole : undefined}
    >
      {leading ? <View className="size-8 items-center justify-center">{leading}</View> : null}
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className={cn("text-subhead font-semibold", titleClassName)} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text
            className={cn("text-footnote text-muted-foreground", subtitleClassName)}
            numberOfLines={subtitleNumberOfLines}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
      {onPress && !trailing ? <ContentIcon icon={ChevronRight} size={16} tone="tertiary" /> : null}
    </Pressable>
  );
};
