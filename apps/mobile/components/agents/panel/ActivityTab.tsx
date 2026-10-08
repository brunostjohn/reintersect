import type { ActivityListItem, PanelTabProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { agentKindName } from "@/lib/agents/agentKind";
import { ActivityTaskRow } from "./ActivityTaskRow";
import { activityListItems, activityRowAction, SECTION_TITLES } from "./activityRows";
import { PanelErrorState, PanelMessage } from "./PanelStates";

export const ActivityTab = ({ panel, active }: PanelTabProps) => {
  const { activity, activityFocus, consumeActivityFocus, conversationType } = panel;
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const list = useRef<FlatList<ActivityListItem>>(null);
  const items = activityListItems(activity.tasks);
  const focusedTask = activityFocus === undefined ? undefined : activity.byId(activityFocus.taskId);
  const focusIndex = items.findIndex(
    (item) => item.type === "task" && item.task.id === focusedTask?.id,
  );

  useEffect(() => {
    if (focusedTask === undefined || activityFocus === undefined) return;
    if (activityRowAction(focusedTask) === "toggleOutput") {
      setExpanded((current) => new Set([...current, focusedTask.id]));
    }

    consumeActivityFocus(activityFocus.nonce);

    if (focusIndex >= 0) {
      list.current?.scrollToIndex({ index: focusIndex, viewPosition: 0.3, animated: true });
    }
  }, [focusedTask, activityFocus, consumeActivityFocus, focusIndex]);

  const toggleOutput = (taskId: string) =>
    setExpanded((current) => {
      const next = new Set(current);

      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);

      return next;
    });

  if (items.length === 0 && activity.failed)
    return (
      <PanelErrorState message={m.agents_panel_activity_load_failed()} onRetry={activity.retry} />
    );

  if (items.length === 0 && activity.loading)
    return (
      <View className="flex-1 items-center justify-center pb-16">
        <ActivityIndicator />
      </View>
    );

  if (items.length === 0)
    return (
      <PanelMessage
        title={m.agents_panel_activity_empty_title()}
        body={
          conversationType === "reintersect"
            ? m.agents_panel_activity_empty_body_commands({
                agent: agentKindName(conversationType),
              })
            : m.agents_panel_activity_empty_body_subagents({
                agent: agentKindName(conversationType),
              })
        }
      />
    );

  return (
    <FlatList
      ref={list}
      testID="activityTab"
      accessibilityLabel={m.agents_panel_activity_list_label()}
      data={items}
      keyExtractor={(item) => item.key}
      contentContainerClassName="px-2 pt-3 pb-10"
      onScrollToIndexFailed={({ index }) =>
        list.current?.scrollToOffset({ offset: index * 56, animated: true })
      }
      renderItem={({ item, index }) =>
        item.type === "heading" ? (
          <View
            accessibilityRole="header"
            className={cn("flex-row items-baseline gap-1.5 px-2 pb-1", index > 0 && "pt-4")}
          >
            <Text className="font-medium text-[13px] text-muted-foreground leading-[18px]">
              {SECTION_TITLES[item.section]()}
            </Text>
            <Text className="text-[13px] text-muted-foreground/60 tabular-nums leading-[18px]">
              {item.count}
            </Text>
          </View>
        ) : (
          <ActivityTaskRow
            task={item.task}
            turnLive={activity.turnLive}
            expanded={expanded.has(item.task.id)}
            active={active}
            onOpenSubagent={(taskId) => panel.openSubagent(taskId, "activity")}
            onToggleOutput={toggleOutput}
          />
        )
      }
    />
  );
};
