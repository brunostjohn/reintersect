import type { ReactNode } from "react";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronDown, ChevronRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

export interface ListSectionHeaderProps {
  title: string;
  open: boolean;
  onToggle?: () => void;
  trailing?: ReactNode;
  testID?: string;
  className?: string;
}

export const ListSectionHeader = ({
  title,
  open,
  onToggle,
  trailing,
  testID,
  className,
}: ListSectionHeaderProps) => {
  const collapsible = onToggle !== undefined;

  return (
    <View testID={testID} className={cn("pt-5", className)}>
      <Pressable
        disabled={!collapsible}
        onPress={() => {
          haptics.select();
          onToggle?.();
        }}
        accessibilityRole={collapsible ? "button" : "header"}
        accessibilityState={collapsible ? { expanded: open } : undefined}
        className="min-h-11 flex-row items-center gap-2 px-4"
      >
        <Text accessibilityRole="header" className="flex-1 font-bold text-title3">
          {title}
        </Text>
        {trailing}
        {collapsible ? (
          <Icon icon={open ? ChevronDown : ChevronRight} size={18} tone="secondary" />
        ) : null}
      </Pressable>
    </View>
  );
};
