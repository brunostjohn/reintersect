import type { LegendListRef } from "@legendapp/list/react-native";
import type { ActivityListItem, PanelTabProps } from "./types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { agentKindName } from "@/lib/agents/agentKind";
import { ListRowKeyContext } from "@/lib/lists/listRowKey";
import { ActivityTaskRow } from "./ActivityTaskRow";
import { activityListItems, activityRowAction, SECTION_TITLES } from "./activityRows";
import { PanelErrorState, PanelMessage } from "./PanelStates";

const LIST_CONTENT_STYLE = { paddingHorizontal: 8, paddingTop: 12, paddingBottom: 40 };

const TASK_ESTIMATE = 56;
const FIRST_HEADING_ESTIMATE = 22;
const HEADING_ESTIMATE = 38;

const itemType = (item: ActivityListItem) => item.type;

const itemEstimate = (item: ActivityListItem, index: number) => {
  if (item.type !== "heading") return undefined;

  return index === 0 ? FIRST_HEADING_ESTIMATE : HEADING_ESTIMATE;
};

export const ActivityTab = ({ panel, active }: PanelTabProps) => {
  const { activity, activityFocus, consumeActivityFocus, conversationType } = panel;
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const list = useRef<LegendListRef>(null);
  const latestPanel = useRef(panel);
  const items = useMemo(() => activityListItems(activity.tasks), [activity.tasks]);
  const rowContext = useMemo(
    () => ({ items, expanded, turnLive: activity.turnLive, active }),
    [items, expanded, activity.turnLive, active],
  );
  const focusedTask = activityFocus === undefined ? undefined : activity.byId(activityFocus.taskId);
  const focusIndex = items.findIndex(
    (item) => item.type === "task" && item.task.id === focusedTask?.id,
  );

  latestPanel.current = panel;

  useEffect(() => {
    if (focusedTask === undefined || activityFocus === undefined) return;
    if (activityRowAction(focusedTask) === "toggleOutput") {
      setExpanded((current) => new Set([...current, focusedTask.id]));
    }

    consumeActivityFocus(activityFocus.nonce);

    if (focusIndex >= 0) {
      void list.current?.scrollToIndex({ index: focusIndex, viewPosition: 0.3, animated: true });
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
    <LegendList
      ref={list}
      testID="activityTab"
      accessibilityLabel={m.agents_panel_activity_list_label()}
      data={items}
      extraData={rowContext}
      keyExtractor={(item) => item.key}
      getItemType={itemType}
      getEstimatedItemSize={itemEstimate}
      estimatedItemSize={TASK_ESTIMATE}
      recycleItems
      contentContainerStyle={LIST_CONTENT_STYLE}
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
          <ListRowKeyContext.Provider value={item.key}>
            <ActivityTaskRow
              task={item.task}
              turnLive={activity.turnLive}
              expanded={expanded.has(item.task.id)}
              active={active}
              onOpenSubagent={(taskId) => latestPanel.current.openSubagent(taskId, "activity")}
              onToggleOutput={toggleOutput}
            />
          </ListRowKeyContext.Provider>
        )
      }
    />
  );
};
