import type { AgentActivityPart } from "@/components/agents/AgentToolDetail";
import { AgentActivityRow } from "@/components/agents/AgentActivityRow";
import { useAgentToolDetail } from "@/components/agents/AgentToolDetail";
import { ACTIVITY_ICONS } from "@/components/agents/activityIcons";
import { activityIcon, activityTitle, toolPartName } from "@/components/agents/agentActivityMeta";
import { codingActivity } from "@/lib/agents/codingLabels";

interface AgentToolResultProps {
  part: AgentActivityPart;
}

export const AgentToolResult = ({ part }: AgentToolResultProps) => {
  const name = toolPartName(part);
  const detail = useAgentToolDetail(part);
  const coding = codingActivity(part);

  return coding === undefined ? (
    <AgentActivityRow
      icon={activityIcon(name, part.state)}
      title={activityTitle({ name, input: part.input, state: part.state })}
      failed={part.state === "output-error"}
    >
      {detail}
    </AgentActivityRow>
  ) : (
    <AgentActivityRow
      icon={ACTIVITY_ICONS[coding.icon]}
      title={coding.label}
      parts={coding.parts}
      failed={coding.icon === "alert"}
    >
      {detail}
    </AgentActivityRow>
  );
};
