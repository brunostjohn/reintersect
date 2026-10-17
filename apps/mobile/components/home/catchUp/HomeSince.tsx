import type { HomeLine } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Check } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { HomeLineItem } from "./HomeLineItem";

export interface HomeSinceProps {
  lines: ReadonlyArray<HomeLine>;
  lookedAtLabel: string;
}

export const HomeSince = ({ lines, lookedAtLabel }: HomeSinceProps) => {
  if (lines.length === 0) {
    return (
      <View testID="homeSinceEmpty" className="min-h-9 flex-row items-center gap-2 px-2">
        <Icon icon={Check} size={14} tone="secondary" />
        <Text className="min-w-0 flex-1 text-[13px] text-muted-foreground">
          {m.activity_since_nothing_new({ time: lookedAtLabel })}
        </Text>
      </View>
    );
  }

  return (
    <View testID="homeSince" accessibilityLabel={m.home_since_title()} className="gap-1">
      <View className="h-7 flex-row items-baseline gap-2 px-1 pt-1">
        <Text accessibilityRole="header" className="font-medium text-[13px] text-foreground">
          {m.home_since_title()}
        </Text>
        <Text className="text-muted-foreground text-xs tabular-nums">
          {m.home_since_time({ time: lookedAtLabel })}
        </Text>
      </View>
      <View className="px-1">
        {lines.map((line, index) => (
          <View key={line.id} className={cn(index > 0 && "border-border/50 border-t")}>
            <HomeLineItem line={line} />
          </View>
        ))}
      </View>
    </View>
  );
};
