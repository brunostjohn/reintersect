import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { AgentClientToolResponse } from "@/hooks/agents/useAgentClientTools";
import { View } from "react-native";
import { AgentConnectionCard } from "@/components/agents/AgentConnectionCard";
import { AgentMultiChoiceCard } from "@/components/agents/AgentMultiChoiceCard";
import { GlassSurface } from "@/components/GlassButton";

type AgentPart = AgentUIMessage["parts"][number];

export type AgentPendingClientPart = Extract<
  AgentPart,
  { type: "tool-multiChoice" | "tool-createConnection" }
>;

export interface AgentPendingClientTool {
  messageId: string;
  part: AgentPendingClientPart;
}

export interface AgentClientToolCardProps {
  tool: AgentPendingClientTool;
  conversationId: string;
  onRespond: (response: AgentClientToolResponse) => Promise<void>;
}

export const AgentClientToolCard = ({
  tool,
  conversationId,
  onRespond,
}: AgentClientToolCardProps) => {
  const { messageId, part } = tool;

  return (
    <View testID="agentClientToolCard" className="px-3 pt-1 pb-2">
      <GlassSurface radius={26}>
        {part.type === "tool-multiChoice" ? (
          <AgentMultiChoiceCard
            key={part.toolCallId}
            part={part}
            onAnswer={(output, resume) =>
              onRespond({
                messageId,
                toolCallId: part.toolCallId,
                toolName: "multiChoice",
                output,
                resume,
              })
            }
          />
        ) : (
          <AgentConnectionCard
            key={part.toolCallId}
            part={part}
            conversationId={conversationId}
            onCancel={(output) =>
              onRespond({
                messageId,
                toolCallId: part.toolCallId,
                toolName: "createConnection",
                output,
                resume: false,
              })
            }
          />
        )}
      </GlassSurface>
    </View>
  );
};
