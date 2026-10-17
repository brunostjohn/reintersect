import type { TabItemVisual } from "@/components/tabBar/types";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { Blobatar } from "@/components/Blobatar";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";

const METRICS = {
  bar: { icon: 24, face: 28, emoji: "text-[22px] leading-[28px]", avatar: "size-7" },
  menu: { icon: 18, face: 22, emoji: "text-[18px] leading-[22px]", avatar: "size-[22px]" },
};

export interface TabItemGlyphProps {
  readonly visual: TabItemVisual;
  readonly color: string;
  readonly size: keyof typeof METRICS;
}

export const TabItemGlyph = ({ visual, color, size }: TabItemGlyphProps) => {
  const metrics = METRICS[size];

  if (visual.type === "icon") return <Icon icon={visual.icon} size={metrics.icon} color={color} />;
  if (visual.type === "emoji") {
    return <Text className={cn("text-center", metrics.emoji)}>{visual.emoji}</Text>;
  }
  if (visual.type === "person") {
    return <AvatarWrapper memberId={visual.memberId} className={metrics.avatar} />;
  }
  return <Blobatar id={visual.conversationId} size={metrics.face} />;
};

export const TabBarBadge = ({ label }: { readonly label: string }) => {
  const theme = useTheme();

  return (
    <View
      className="h-[18px] min-w-[18px] items-center justify-center rounded-full px-1"
      style={{ backgroundColor: theme.brand }}
    >
      <Text
        className="font-semibold text-[11px] leading-[14px] tabular-nums"
        style={{ color: theme.brandForeground }}
      >
        {label}
      </Text>
    </View>
  );
};
