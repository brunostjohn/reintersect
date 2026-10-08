import type { MutatorResult, QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { useAgentModels } from "@/lib/agents/model";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { conversationTypeAllowsProvider } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { useState } from "react";
import { AgentRunSettings } from "@/components/agents/AgentRunSettings";
import { formatAgentModelName } from "@/components/agents/agentConversationMeta";
import { modelMenuStatus } from "@/components/models/ModelPicker";
import { resolveSelectedModel } from "@/components/models/modelMenuTree";
import { awaitAgentMutation } from "@/lib/agents/mutation";
import { showToast } from "@/lib/toast";

interface AgentModelControlsProps {
  conversation: NonNullable<QueryResultType<typeof queries.ai.conversation>>;
  models: ReturnType<typeof useAgentModels>;
}

export const AgentModelControls = ({ conversation, models }: AgentModelControlsProps) => {
  const zero = useZero();
  const [pending, setPending] = useState(false);
  const agent = conversation.conversationType;
  const available = (models.data?.models ?? []).filter((model) =>
    conversationTypeAllowsProvider(agent, model.provider),
  );
  const selectedModel = resolveSelectedModel(available, conversation.modelId);
  const efforts = selectedModel?.reasoningEfforts ?? [];
  const effort = conversation.reasoningEffort ?? undefined;

  const settle = async (mutation: MutatorResult) => {
    if (pending) return;
    setPending(true);
    try {
      await awaitAgentMutation(mutation);
    } catch {
      showToast({
        title: m.agents_native_load_failed(),
        detail: m.common_feedback_please_try_again(),
        kind: "error",
      });
    } finally {
      setPending(false);
    }
  };

  return (
    <AgentRunSettings
      agent={agent}
      status={modelMenuStatus(models)}
      models={available}
      model={selectedModel}
      provider={conversation.modelProvider}
      fallbackLabel={formatAgentModelName(conversation.modelId)}
      efforts={efforts}
      effort={effort && efforts.includes(effort) ? effort : undefined}
      onSelectModel={(model) =>
        void settle(
          zero.mutate(
            mutators.ai.setConversationModel({
              id: conversation.id,
              modelId: model.id,
              modelProvider: model.provider,
            }),
          ),
        )
      }
      onSelectEffort={(reasoningEffort) =>
        void settle(
          zero.mutate(
            mutators.ai.setConversationReasoningEffort({ id: conversation.id, reasoningEffort }),
          ),
        )
      }
      onRetry={() => void models.refetch()}
    />
  );
};
