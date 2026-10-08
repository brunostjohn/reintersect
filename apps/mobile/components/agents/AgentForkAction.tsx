import type { AgentTurnContext } from "@/components/agents/types";
import { m } from "@reintersect/copy/messages";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { Check, GitFork } from "lucide-react-native";
import { AgentActionButton } from "@/components/agents/AgentMessageActions";
import { useCopyConversation } from "@/hooks/agents/useCopyConversation";
import { useStatusColor } from "@/hooks/useStatusColor";

interface ForkPoint {
  id: string;
  completedAt?: number | null;
}

interface AgentForkActionProps {
  turn: AgentTurnContext;
  message: ForkPoint;
}

export const AgentForkAction = ({ turn, message }: AgentForkActionProps) => {
  const copier = useCopyConversation(turn.conversationId);
  const success = useStatusColor("success");
  const forkable =
    AGENT_CAPABILITIES[turn.conversationType].copy &&
    message.completedAt != null &&
    !(turn.pendingClientTool && message.id === turn.lastAssistantMessageId);

  if (!forkable) return null;
  return (
    <AgentActionButton
      icon={copier.isSuccess ? Check : GitFork}
      label={copier.isSuccess ? m.agents_fork_created() : m.agents_fork_from_here()}
      color={copier.isSuccess ? success : undefined}
      spinning={copier.isPending && !copier.isSuccess}
      busy={copier.isPending && !copier.isSuccess}
      disabled={copier.isPending}
      onPress={() => copier.fork(message.id)}
    />
  );
};
