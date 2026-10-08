import type { ReactNode } from "react";
import { Text } from "@reintersect/ui-react-native";
import { ChevronRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";

const LEADING_COLUMN = 20;

export interface OnboardingRowProps {
  title: string;
  subtitle?: string;
  leading: ReactNode;
  onPress?: () => void;
}

export const OnboardingRow = ({ title, subtitle, leading, onPress }: OnboardingRowProps) => (
  <Pressable
    accessibilityRole={onPress === undefined ? undefined : "button"}
    accessibilityLabel={title}
    disabled={onPress === undefined}
    onPress={onPress}
    className="min-h-[52px] flex-row items-center gap-3 px-4 py-3 active:bg-accent"
  >
    <View className="items-center" style={{ width: LEADING_COLUMN }}>
      {leading}
    </View>
    <View className="min-w-0 flex-1">
      <Text numberOfLines={1} className="text-body">
        {title}
      </Text>
      {subtitle === undefined ? null : (
        <Text className="mt-0.5 text-footnote text-muted-foreground">{subtitle}</Text>
      )}
    </View>
    {onPress === undefined ? null : <Icon icon={ChevronRight} size={16} tone="tertiary" />}
  </Pressable>
);
