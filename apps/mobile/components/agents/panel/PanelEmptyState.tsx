import type { ConversationPanel } from "./types";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";

interface PanelEmptyStateProps {
  panel: ConversationPanel;
}

export const PanelEmptyState = ({ panel }: PanelEmptyStateProps) => (
  <View className="flex-1 justify-center gap-2 px-4 pb-16">
    {panel.menuKinds.map(({ kind, icon, menu }) => {
      const locked = menu.requiresWrite && !panel.canWrite;

      return (
        <Pressable
          key={kind}
          testID={`panelEmpty-${kind}`}
          accessibilityRole="button"
          accessibilityState={{ disabled: locked }}
          disabled={locked}
          onPress={() => menu.open(panel)}
          className={cn(
            "h-12 flex-row items-center gap-3 rounded-xl bg-muted/40 px-3.5 active:bg-muted/70 dark:bg-white/[0.07] dark:active:bg-white/10",
            locked && "opacity-50",
          )}
        >
          <Icon icon={icon} size={18} />
          <Text numberOfLines={1} className="text-[15px] text-foreground">
            {menu.label()}
          </Text>
        </Pressable>
      );
    })}
  </View>
);
