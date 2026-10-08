import type { ConversationTask, PanelTabProps, TaskPhase } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { ScrollView, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { taskLatestLine, taskPhaseLabel } from "./activityRows";
import { isTaskPhaseOngoing, taskPhase } from "./conversationTasks";
import { PanelMessage } from "./PanelStates";
import { SubagentTranscript } from "./SubagentTranscript";
import { TaskElapsed } from "./TaskElapsed";

const POP_IN_MS = 360;
const FAILURE_MAX_HEIGHT = 128;

interface SubagentHeaderProps {
  title: string;
  task: ConversationTask | undefined;
  phase: TaskPhase | undefined;
}

const SubagentHeader = ({ title, task, phase }: SubagentHeaderProps) => {
  const ongoing = phase !== undefined && isTaskPhaseOngoing(phase);
  const latest =
    task !== undefined && phase !== undefined && ongoing ? taskLatestLine(task, phase) : "";
  const failure = task?.state === "Failed" ? (task.summary?.trim() ?? "") : "";

  return (
    <View className="border-foreground/10 border-b px-4 py-3">
      <Text
        accessibilityRole="header"
        numberOfLines={2}
        className="font-medium text-[15px] leading-5"
      >
        {title}
      </Text>
      {task !== undefined && phase !== undefined ? (
        <View className="mt-0.5 flex-row items-baseline gap-1.5">
          <Text
            className={cn(
              "text-[13px] leading-[18px]",
              phase === "failed" ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {taskPhaseLabel(phase)}
          </Text>
          <TaskElapsed task={task} phase={phase} />
        </View>
      ) : null}
      {latest ? (
        <Animated.View key={latest} entering={FadeIn.duration(POP_IN_MS)} className="mt-1">
          <Text className="text-[13px] text-muted-foreground leading-5">{latest}</Text>
        </Animated.View>
      ) : null}
      {failure ? (
        <ScrollView
          nestedScrollEnabled
          style={{ maxHeight: FAILURE_MAX_HEIGHT }}
          className="mt-2 rounded-md border border-border bg-muted/30"
          contentContainerClassName="px-3 py-2"
        >
          <Text className="font-mono text-[12px] text-muted-foreground leading-4">{failure}</Text>
        </ScrollView>
      ) : null}
    </View>
  );
};

export const SubagentTab = ({ tab, panel }: PanelTabProps) => {
  const { conversationId, targetId } = tab;
  const [task, details] = useQuery(
    targetId === null
      ? undefined
      : queries.ai.conversationTask({ conversationId, taskId: targetId }),
  );
  const phase =
    task === undefined ? undefined : taskPhase({ task, turnLive: panel.activity.turnLive });
  const childConversationId = task?.subagentConversationId ?? undefined;
  const settled = task !== undefined && phase !== undefined && !isTaskPhaseOngoing(phase);

  if (targetId === null || (details.type === "complete" && task === undefined))
    return (
      <PanelMessage
        title={m.agents_panel_subagent_missing_title()}
        body={m.agents_panel_subagent_missing_body()}
      />
    );

  return (
    <View testID="subagentTab" className="flex-1">
      <SubagentHeader title={task?.description.trim() || tab.title} task={task} phase={phase} />
      {childConversationId !== undefined && panel.conversationType !== "reintersect" ? (
        <SubagentTranscript
          conversationId={childConversationId}
          conversationType={panel.conversationType}
          running={phase === "running"}
        />
      ) : null}
      {childConversationId === undefined && settled ? (
        <Text className="mx-4 mt-4 text-[15px] text-muted-foreground leading-5">
          {m.agents_panel_subagent_empty()}
        </Text>
      ) : null}
    </View>
  );
};
