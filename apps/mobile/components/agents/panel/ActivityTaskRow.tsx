import type { AgentTaskKind } from "@reintersect/database/browser";
import type { LucideIcon } from "lucide-react-native";
import type { ConversationTask, TaskPhase } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Bot, ChevronDown, Eye, Github, PanelRightOpen, SquareTerminal } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { WordFitText } from "@/components/WordFitText";
import {
  activityRowAction,
  taskLatestLine,
  taskName,
  taskOutputTarget,
  taskPhaseLabel,
} from "./activityRows";
import { isTaskPhaseOngoing, taskPhase } from "./conversationTasks";
import { RunningPulse } from "./RunningPulse";
import { TaskElapsed } from "./TaskElapsed";
import { TaskOutputLog } from "./TaskOutputLog";

const TASK_KIND_ICONS: Readonly<Record<AgentTaskKind, LucideIcon>> = {
  Subagent: Bot,
  BackgroundCommand: SquareTerminal,
  Command: SquareTerminal,
  RepositorySetup: Github,
  Monitor: Eye,
};

const MONO_LINE_KINDS: ReadonlySet<AgentTaskKind> = new Set<AgentTaskKind>([
  "Command",
  "BackgroundCommand",
  "Monitor",
]);

interface ActivityTaskRowProps {
  task: ConversationTask;
  turnLive: boolean;
  expanded: boolean;
  active: boolean;
  onOpenSubagent: (taskId: string) => void;
  onToggleOutput: (taskId: string) => void;
}

interface TaskRowContentProps {
  task: ConversationTask;
  phase: TaskPhase;
  expanded: boolean;
}

const TaskRowContent = ({ task, phase, expanded }: TaskRowContentProps) => {
  const action = activityRowAction(task);
  const latest = taskLatestLine(task, phase);

  return (
    <>
      <View className="h-5 w-4 items-center justify-center">
        <Icon icon={TASK_KIND_ICONS[task.kind]} size={14} />
      </View>
      <View className="min-w-0 flex-1">
        <View className="min-w-0 flex-row items-baseline gap-2">
          <RunningPulse active={phase === "running"} className="min-w-0 shrink">
            <Text
              numberOfLines={1}
              className={cn(
                "text-foreground leading-5",
                task.kind === "Command" ? "font-mono text-[12px]" : "text-[15px]",
              )}
            >
              {taskName(task)}
            </Text>
          </RunningPulse>
          <View className="ml-auto shrink-0 flex-row items-baseline gap-1.5">
            <Text
              className={cn(
                "text-[12px] leading-4",
                phase === "failed" ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {taskPhaseLabel(phase)}
            </Text>
            <TaskElapsed task={task} phase={phase} />
          </View>
        </View>
        {latest ? (
          <WordFitText
            text={latest}
            numberOfLines={1}
            className={cn(
              "leading-5",
              isTaskPhaseOngoing(phase) ? "text-muted-foreground" : "text-muted-foreground/70",
              MONO_LINE_KINDS.has(task.kind) ? "font-mono text-[11px]" : "text-[13px]",
            )}
          />
        ) : null}
      </View>
      {action === "openSubagent" ? (
        <View className="mt-0.5">
          <Icon icon={PanelRightOpen} size={14} />
        </View>
      ) : null}
      {action === "toggleOutput" ? (
        <View className="mt-0.5" style={{ transform: [{ rotate: expanded ? "180deg" : "0deg" }] }}>
          <Icon icon={ChevronDown} size={14} />
        </View>
      ) : null}
    </>
  );
};

export const ActivityTaskRow = ({
  task,
  turnLive,
  expanded,
  active,
  onOpenSubagent,
  onToggleOutput,
}: ActivityTaskRowProps) => {
  const phase = taskPhase({ task, turnLive });
  const action = activityRowAction(task);
  const outputTarget = taskOutputTarget(task);
  const name = taskName(task);
  const content = <TaskRowContent task={task} phase={phase} expanded={expanded} />;
  const rowClass = "min-w-0 flex-row items-start gap-2.5 rounded-lg px-2 py-2.5";

  return (
    <View testID={`activityTask-${task.id}`}>
      {action === "none" ? (
        <View className={rowClass}>{content}</View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            action === "openSubagent"
              ? m.agents_panel_activity_open_subagent({ name })
              : m.agents_panel_activity_toggle_output({ name })
          }
          accessibilityState={action === "toggleOutput" ? { expanded } : undefined}
          onPress={() =>
            action === "openSubagent" ? onOpenSubagent(task.id) : onToggleOutput(task.id)
          }
          className={cn(rowClass, "active:bg-accent")}
        >
          {content}
        </Pressable>
      )}
      {expanded && outputTarget !== undefined ? (
        <View className="pb-1.5 pl-8">
          <TaskOutputLog target={outputTarget} live={active && phase === "running"} />
        </View>
      ) : null}
    </View>
  );
};
