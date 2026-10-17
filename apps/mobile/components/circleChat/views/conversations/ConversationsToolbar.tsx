import type { ConversationsTab } from "./conversationsFilters";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ListFilter } from "lucide-react-native";
import { Pressable, ScrollView, View } from "react-native";
import { ViewPill } from "@/components/circleChat/views/shared/ViewPill";
import { Icon } from "@/components/native/Icon";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { haptics } from "@/lib/haptics";
import { CONVERSATIONS_TABS } from "./conversationsFilters";

const FILTER_ICON_SIZE = 14;

export interface ConversationsTabsProps {
  tab: ConversationsTab;
  needsMe: string | undefined;
  onTab: (tab: ConversationsTab) => void;
}

export const ConversationsTabs = ({ tab, needsMe, onTab }: ConversationsTabsProps) => {
  const agentNoun = useAgentNoun();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={m.circle_chat_views_conversations_tabs_label()}
      contentContainerClassName="items-center gap-0.5 px-3"
      className="min-w-0 flex-1"
    >
      {CONVERSATIONS_TABS.map((option) => (
        <ViewPill
          key={option}
          testID={`conversationsTab-${option}`}
          label={m.circle_chat_views_conversations_tab({ tab: option, agent: agentNoun.title })}
          trailing={option === "needsMe" ? needsMe : undefined}
          selected={tab === option}
          onPress={() => onTab(option)}
        />
      ))}
    </ScrollView>
  );
};

export interface FiltersButtonProps {
  count: number;
  onPress: () => void;
}

export const FiltersButton = ({ count, onPress }: FiltersButtonProps) => (
  <Pressable
    testID="conversationsFiltersButton"
    accessibilityRole="button"
    accessibilityLabel={
      count === 0
        ? m.circle_chat_views_conversations_filters()
        : m.circle_chat_views_conversations_filters_active({ count })
    }
    onPress={() => {
      haptics.tap();
      onPress();
    }}
    className={cn(
      "h-9 shrink-0 flex-row items-center gap-1.5 rounded-md px-2.5",
      count === 0 ? "active:bg-muted/60" : "bg-muted",
    )}
    style={{ borderCurve: "continuous" }}
  >
    <View className="size-4 items-center justify-center">
      {count === 0 ? (
        <Icon icon={ListFilter} size={FILTER_ICON_SIZE} tone="secondary" />
      ) : (
        <View className="size-4 items-center justify-center rounded-full bg-foreground">
          <Text className="font-semibold text-[10px] text-background tabular-nums leading-none">
            {count}
          </Text>
        </View>
      )}
    </View>
    <Text
      className={cn(
        "font-medium text-[13px]",
        count === 0 ? "text-muted-foreground" : "text-foreground",
      )}
    >
      {m.circle_chat_views_conversations_filters()}
    </Text>
  </Pressable>
);

export interface ConversationsToolbarProps extends ConversationsTabsProps {
  filterCount: number;
  onFilters: () => void;
}

export const ConversationsToolbar = ({
  tab,
  needsMe,
  onTab,
  filterCount,
  onFilters,
}: ConversationsToolbarProps) => (
  <View className="flex-row items-center gap-1 bg-background pt-2 pr-3 pb-1">
    <ConversationsTabs tab={tab} needsMe={needsMe} onTab={onTab} />
    <FiltersButton count={filterCount} onPress={onFilters} />
  </View>
);
