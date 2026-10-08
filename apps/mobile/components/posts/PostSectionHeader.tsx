import type { LucideIcon } from "lucide-react-native";
import { Text } from "@reintersect/ui-react-native";
import { ChevronDown, ChevronUp } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

const HEADER_HIT_SLOP = { bottom: 10, left: 8, right: 16, top: 10 };

export interface PostSectionHeaderProps {
  title: string;
  open: boolean;
  onToggle: () => void;
  icon?: LucideIcon;
  indicator?: boolean;
  indicatorLabel?: string;
  testID?: string;
}

export const PostSectionHeader = ({
  title,
  open,
  onToggle,
  icon,
  indicator = false,
  indicatorLabel,
  testID,
}: PostSectionHeaderProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityState={{ expanded: open }}
    accessibilityHint={indicator ? indicatorLabel : undefined}
    onPress={() => {
      haptics.select();
      onToggle();
    }}
    hitSlop={HEADER_HIT_SLOP}
    className="flex-row items-center gap-1.5 self-start py-1 active:opacity-60"
  >
    {icon ? <Icon icon={icon} size={14} tone="secondary" /> : null}
    <Text accessibilityRole="header" className="font-medium text-muted-foreground text-xs">
      {title}
    </Text>
    {indicator ? <View className="size-1.5 rounded-full bg-brand-600 dark:bg-brand-300" /> : null}
    <Icon icon={open ? ChevronUp : ChevronDown} size={14} tone="secondary" />
  </Pressable>
);
