import type { MutatorResult } from "@reintersect/database/zero";
import { m } from "@reintersect/copy/messages";
import { restoreEnrichedDraft } from "@/hooks/editor/useEnrichedDraft";
import { useActiveMemberIds } from "@/lib/member";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

interface AgentComposerDraftKeyOptions {
  readonly userId: string;
  readonly organizationId: string;
  readonly conversationId: string;
}

export const agentComposerDraftKey = ({
  userId,
  organizationId,
  conversationId,
}: AgentComposerDraftKeyOptions) => `agent:${userId}:${organizationId}:${conversationId}:files`;

interface AgentPromptMutationOptions {
  readonly conversationId: string;
  readonly organizationId: string | undefined;
}

export const useAgentPromptMutation = ({
  conversationId,
  organizationId,
}: AgentPromptMutationOptions) => {
  const { userId } = useActiveMemberIds();

  return (mutate: () => MutatorResult, text: string) =>
    void observeMutation(mutate).confirmed.then((confirmed) => {
      if (confirmed) return;
      showToast({ kind: "error", title: m.agents_native_message_failed() });
      if (organizationId === undefined) return;
      restoreEnrichedDraft(
        `${agentComposerDraftKey({ userId, organizationId, conversationId })}:text`,
        text,
      );
    });
};
