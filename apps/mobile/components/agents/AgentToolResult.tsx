import type { AgentActivityPart } from "@/components/agents/AgentToolDetail";
import { AgentActivityRow } from "@/components/agents/AgentActivityRow";
import { useAgentToolDetail } from "@/components/agents/AgentToolDetail";
import { ACTIVITY_ICONS } from "@/components/agents/activityIcons";
import {
  activityIcon,
  activityTitle,
  isConnectorExecuteTool,
  isConnectorSearchTool,
  toolPartName,
} from "@/components/agents/agentActivityMeta";
import { AgentConnectorExecute } from "@/components/agents/connectors/AgentConnectorExecute";
import { AgentSearchConnector } from "@/components/agents/connectors/AgentSearchConnector";
import { codingActivity } from "@/lib/agents/codingLabels";

interface AgentToolResultProps {
  part: AgentActivityPart;
  conversationId?: string;
}

const ToolResultRow = ({ part }: AgentToolResultProps) => {
  const name = toolPartName(part);
  const detail = useAgentToolDetail(part);
  const coding = codingActivity(part);

  return coding === undefined ? (
    <AgentActivityRow
      icon={activityIcon(name, part.state)}
      title={activityTitle({ name, input: part.input, output: part.output, state: part.state })}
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

export const AgentToolResult = ({ part, conversationId }: AgentToolResultProps) => {
  const name = toolPartName(part);

  if (isConnectorExecuteTool(name))
    return (
      <AgentConnectorExecute
        part={part}
        conversationId={conversationId}
        fallback={<ToolResultRow part={part} />}
      />
    );
  if (isConnectorSearchTool(name))
    return <AgentSearchConnector part={part} fallback={<ToolResultRow part={part} />} />;

  return <ToolResultRow part={part} />;
};
