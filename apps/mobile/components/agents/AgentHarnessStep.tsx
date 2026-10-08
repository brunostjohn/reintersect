import type { ReactNode } from "react";
import type { ConversationPanel, ConversationTask } from "@/components/agents/panel/types";
import type { HarnessStepPart, StepActivity } from "@/lib/agents/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { PanelRightOpen, ScrollText } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AgentActivityRow } from "@/components/agents/AgentActivityRow";
import {
  AgentHarnessStepBody,
  hasHarnessStepBody,
} from "@/components/agents/AgentHarnessStepDetail";
import { AgentSpinner } from "@/components/agents/AgentMessageParts";
import { ACTIVITY_ICONS } from "@/components/agents/activityIcons";
import { taskPhase } from "@/components/agents/panel/conversationTasks";
import { useAgentPanel } from "@/components/agents/panel/panelContext";
import { useChainItemDetail } from "@/components/agents/useChainItemDetail";
import { Icon } from "@/components/native/Icon";
import { agentCallActivity } from "@/lib/agents/agentCallLabels";
import { harnessView } from "@/lib/agents/harnessItems";
import { harnessStepActivity } from "@/lib/agents/harnessStepLabels";
import {
  backgroundCommandTaskActivity,
  monitorTaskActivity,
  subagentTaskActivity,
  subagentTaskName,
} from "@/lib/agents/taskStepLabels";

interface StepTask {
  readonly panel: ConversationPanel;
  readonly task: ConversationTask;
}

const stepTask = (panel: ConversationPanel | undefined, part: HarnessStepPart) => {
  if (panel === undefined) return undefined;
  if (part.step.kind === "agentCall") {
    const task = panel.activity.agentTask(part.step.targets.map(({ agentId }) => agentId));

    return part.step.targets.length === 1 && task !== undefined ? { panel, task } : undefined;
  }

  const task = panel.activity.byToolCallId(part.toolCallId);

  return task === undefined ? undefined : { panel, task };
};

const taskActivity = (part: HarnessStepPart, owner: StepTask | undefined): StepActivity => {
  if (owner === undefined) return harnessStepActivity(part);

  const { task, panel } = owner;
  const phase = taskPhase({ task, turnLive: panel.activity.turnLive });

  switch (part.step.kind) {
    case "subagent":
      return subagentTaskActivity(part.step, task, phase);
    case "backgroundCommand":
      return backgroundCommandTaskActivity(part.step, phase);
    case "monitor":
      return Option.getOrElse(monitorTaskActivity(part.step, task, phase), () =>
        harnessStepActivity(part),
      );
    case "agentCall":
      return agentCallActivity(part, part.step, task.description?.trim() || undefined);
    default:
      return harnessStepActivity(part);
  }
};

const TaskAction = ({ owner, part }: { owner: StepTask; part: HarnessStepPart }) => {
  const { panel, task } = owner;
  const subagent = task.kind === "Subagent";
  const name =
    part.step.kind === "subagent" ? subagentTaskName(part.step, task) : (task.description ?? "");

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={subagent ? m.agents_panel_activity_open_subagent({ name }) : undefined}
      onPress={() =>
        subagent
          ? panel.openSubagent(task.id, "transcript")
          : panel.openActivity("transcript", task.id)
      }
      className="h-8 flex-row items-center gap-1.5 self-start rounded-full border border-border bg-background px-3 active:bg-accent"
    >
      <Icon icon={subagent ? PanelRightOpen : ScrollText} size={14} tone="label" />
      <Text className="font-medium text-footnote text-foreground">
        {subagent ? m.common_actions_open() : m.agents_activity_task_show_output()}
      </Text>
    </Pressable>
  );
};

interface LoadedStepBodyProps {
  conversationId: string;
  itemId: string;
  part: HarnessStepPart;
  live: boolean;
  actions?: ReactNode;
}

const loadedStep = (loaded: unknown, part: HarnessStepPart, live: boolean) =>
  Option.getOrElse(
    Option.flatMap(harnessView(loaded, { live }), (view) =>
      view.kind === "step" && view.part.step.kind === part.step.kind
        ? Option.some(view.part)
        : Option.none(),
    ),
    () => part,
  );

const LoadedStepBody = ({ conversationId, itemId, part, live, actions }: LoadedStepBodyProps) => {
  const detail = useChainItemDetail({ conversationId, itemId });
  const loaded = detail.part ?? detail.summary;

  if (loaded === undefined && !detail.missing && !detail.failed) return <AgentSpinner />;

  return (
    <AgentHarnessStepBody
      part={loadedStep(loaded, part, live)}
      stored={
        detail.summary === undefined ? undefined : { failed: detail.failed, onRetry: detail.retry }
      }
      actions={actions}
    />
  );
};

interface AgentHarnessStepProps {
  conversationId: string;
  itemId?: string;
  part: HarnessStepPart;
  live: boolean;
}

export const AgentHarnessStep = ({ conversationId, itemId, part, live }: AgentHarnessStepProps) => {
  const owner = stepTask(useAgentPanel(), part);
  const activity = taskActivity(part, owner);
  const actions =
    owner !== undefined && owner.task.kind !== "RepositorySetup" ? (
      <TaskAction owner={owner} part={part} />
    ) : undefined;
  const body =
    itemId === undefined ? (
      <AgentHarnessStepBody part={part} actions={actions} />
    ) : (
      <LoadedStepBody
        conversationId={conversationId}
        itemId={itemId}
        part={part}
        live={live}
        actions={actions}
      />
    );
  const expandable = itemId !== undefined || hasHarnessStepBody(part) || actions !== undefined;

  return (
    <AgentActivityRow
      icon={ACTIVITY_ICONS[activity.icon]}
      title={activity.label}
      parts={activity.parts}
      failed={activity.icon === "alert"}
    >
      {expandable ? <View className="gap-3">{body}</View> : undefined}
    </AgentActivityRow>
  );
};
