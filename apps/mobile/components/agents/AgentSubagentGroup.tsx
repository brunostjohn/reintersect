import type { GroupedSubagent } from "@/lib/agents/chainRows";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Bot } from "lucide-react-native";
import { View } from "react-native";
import { AgentActivityRow } from "@/components/agents/AgentActivityRow";
import { AgentHarnessStep } from "@/components/agents/AgentHarnessStep";
import { ChainStep } from "@/components/agents/chain/ChainRail";
import { taskPhase } from "@/components/agents/panel/conversationTasks";
import { useAgentPanel } from "@/components/agents/panel/panelContext";
import { itemDetailId } from "@/lib/agents/chainRows";
import { countedText, subagentGroupSummary, subagentPartPhase } from "@/lib/agents/subagentGroups";

interface AgentSubagentGroupProps {
  conversationId: string;
  members: readonly GroupedSubagent[];
  live: boolean;
}

export const AgentSubagentGroup = ({ conversationId, members, live }: AgentSubagentGroupProps) => {
  const panel = useAgentPanel();
  const phases = members.map((member) => {
    const task = panel?.activity.byToolCallId(member.part.toolCallId);

    return task === undefined || panel === undefined
      ? subagentPartPhase(member)
      : taskPhase({ task, turnLive: panel.activity.turnLive });
  });
  const summary = subagentGroupSummary(phases);
  const label = countedText(summary.label);

  return (
    <AgentActivityRow
      icon={Bot}
      title={label}
      footnote={
        summary.unfinished > 0 ? (
          <Text className="text-caption1 text-muted-foreground">
            {m.agents_activity_subagent_group_unfinished({ count: summary.unfinished })}
          </Text>
        ) : undefined
      }
    >
      <View className="gap-2">
        {members.map((member, index) => (
          <ChainStep key={member.item.key} continues={index < members.length - 1}>
            <AgentHarnessStep
              conversationId={conversationId}
              itemId={itemDetailId(member.item)}
              part={member.part}
              live={live}
            />
          </ChainStep>
        ))}
      </View>
    </AgentActivityRow>
  );
};
