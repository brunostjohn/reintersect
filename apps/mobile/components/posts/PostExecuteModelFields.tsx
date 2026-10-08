import type { ConversationType } from "@reintersect/database/browser";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { conversationTypeAllowsProvider } from "@reintersect/effect/schema";
import { Brain } from "lucide-react-native";
import { useState } from "react";
import { reasoningEffortLabel } from "@/components/agents/agentConversationMeta";
import { Icon } from "@/components/native/Icon";
import { PostExecuteModelPicker } from "@/components/posts/PostExecuteModelPicker";
import { SelectField, selectOptionItems } from "@/components/SelectField";
import { readAgentModelSelection, useAgentModels } from "@/lib/agents/model";
import { auth } from "@/lib/auth";

export const useExecuteModelSelection = (agent: ConversationType) => {
  const { data: session } = auth.useSession();
  const models = useAgentModels();
  const [modelId, setModelId] = useState<string | null>(null);
  const [effort, setEffort] = useState<ReasoningEffort | null>(null);
  const available = (models.data?.models ?? []).filter((candidate) =>
    conversationTypeAllowsProvider(agent, candidate.provider),
  );
  const remembered = readAgentModelSelection(available, {
    userId: session?.user.id,
    orgId: session?.session.activeOrganizationId ?? undefined,
    conversationType: agent,
  });
  const model = available.find((entry) => entry.id === modelId) ?? remembered?.model;
  const chosenEffort = effort && model?.reasoningEfforts?.includes(effort) ? effort : undefined;
  const rememberedEffort = modelId === null ? remembered?.reasoningEffort : undefined;

  return {
    models,
    available,
    model,
    effort:
      chosenEffort ??
      rememberedEffort ??
      model?.defaultReasoningEffort ??
      model?.reasoningEfforts?.[0],
    selectModel: (id: string) => {
      setModelId(id);
      setEffort(null);
    },
    selectEffort: setEffort,
  };
};

export interface PostExecuteModelFieldsProps {
  models: readonly ModelDetails[];
  showProviderIcon: boolean;
  selectedModel: ModelDetails | undefined;
  selectedEffort: ReasoningEffort | undefined;
  onSelectModel: (modelId: string) => void;
  onSelectEffort: (effort: ReasoningEffort) => void;
}

export const PostExecuteModelFields = ({
  models,
  showProviderIcon,
  selectedModel,
  selectedEffort,
  onSelectModel,
  onSelectEffort,
}: PostExecuteModelFieldsProps) => {
  if (models.length === 0) return null;

  const efforts = selectedModel?.reasoningEfforts ?? [];

  return (
    <>
      <PostExecuteModelPicker
        models={models}
        showProviderIcon={showProviderIcon}
        selectedModel={selectedModel}
        onSelectModel={onSelectModel}
      />
      {selectedEffort && efforts.length > 0 ? (
        <SelectField
          testID="postExecuteEffort"
          className="mt-5"
          label={m.agents_reasoning_effort_label()}
          value={reasoningEffortLabel(selectedEffort)}
          leading={<Icon icon={Brain} size={16} tone="secondary" />}
        >
          {selectOptionItems({
            options: efforts.map((effort) => ({
              value: effort,
              label: reasoningEffortLabel(effort),
            })),
            value: selectedEffort,
            onChange: onSelectEffort,
          })}
        </SelectField>
      ) : null}
    </>
  );
};
