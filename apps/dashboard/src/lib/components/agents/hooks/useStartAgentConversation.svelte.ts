import type { AutoShareIntent } from "$lib/components/agents/conversation/draftSharing.svelte";
import type { SearchMode } from "$lib/search/types";
import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { createQuery, useQueryClient } from "@tanstack/svelte-query";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { analytics } from "$lib/analytics";
import { currentAnalyticsSessionId } from "$lib/analytics/session";
import { availableModelsQueryOptions } from "$lib/components/agents/composer/modelQueries";
import { plainTextDoc } from "$lib/components/agents/composer/plainTextDoc";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroMutation } from "$lib/components/zero";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
import { LastAgentModelStore } from "$lib/preferences/agentModel.svelte";
import { looksLikeQuestion } from "$lib/search/questionGate.svelte";
import { usePendingSendContext } from "./pendingSendContext.svelte";
import { buildStartGenerationArgs } from "./startGenerationArgs";

export type StartAgentConversationOutcome = "started" | "no_model" | "rejected" | "failed";

export interface StartAgentConversationOptions {
  enabled?: () => boolean;
  autoShare?: AutoShareIntent;
}

export const useStartAgentConversation = ({
  enabled = () => true,
  autoShare,
}: StartAgentConversationOptions = {}) => {
  const auth = useAuthContext();
  const queryClient = useQueryClient();
  const pending = usePendingSendContext();
  const agentsFlag = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const lastAgentModel = new LastAgentModelStore(auth.userId);
  const modelsQuery = createQuery(() => ({
    ...availableModelsQueryOptions(auth.userId),
    enabled: agentsFlag.flagValue === true && enabled(),
  }));
  const defaultSelection = $derived(
    modelsQuery.data === undefined ? undefined : lastAgentModel.resolve(modelsQuery.data.models),
  );

  const startMutation = useZeroMutation(() => ({
    mutator: mutators.ai.startGeneration,
    settlement: "authoritative",
    notifyError: false,
    onSuccess: (args) => {
      pending.delete(args.userMessage.id);
    },
    onError: (_failure, args) => {
      const item = pending.get(args.userMessage.id);

      if (item === undefined || item.status === "failed") return;

      pending.set(item.id, { ...item, status: "failed" });
    },
  }));

  const resolveModel = async () => {
    if (modelsQuery.data !== undefined) return defaultSelection;

    const { remembered } = lastAgentModel;

    if (remembered !== undefined) return remembered;

    const { models } = await queryClient.ensureQueryData(availableModelsQueryOptions(auth.userId));

    return lastAgentModel.resolve(models);
  };

  const start = async (
    text: string,
    searchMode?: SearchMode,
  ): Promise<StartAgentConversationOutcome> => {
    const trimmed = text.trim();

    if (!agentsFlag.flagValue || trimmed.length === 0) return "rejected";

    const model = await resolveModel().catch(() => null);

    if (model === null) return "failed";
    if (model === undefined) return "no_model";

    const conversationId = createId();
    const { start: args, receipt } = buildStartGenerationArgs({
      conversationId,
      conversationType: "reintersect",
      content: plainTextDoc(trimmed),
      model,
      attachmentIds: [],
      now: Date.now(),
      posthogSessionId: currentAnalyticsSessionId(),
      autoShare,
    });

    pending.set(receipt.id, receipt);
    void startMutation.mutate(args);
    if (searchMode !== undefined) {
      analytics.capture("search_agent_asked", {
        query_length: trimmed.length,
        question_detected: looksLikeQuestion(trimmed),
        search_mode: searchMode,
      });
    }
    await goto(resolve(`/agents/${conversationId}`), {
      state: { activeAgentConversationId: conversationId },
    });

    return "started";
  };

  return {
    get enabled() {
      return agentsFlag.flagValue;
    },
    get hasModel() {
      return defaultSelection !== undefined;
    },
    get ready() {
      return modelsQuery.data !== undefined;
    },
    start,
  };
};
