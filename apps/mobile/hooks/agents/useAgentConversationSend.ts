import type { QueryResultType } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import type { useAgentModels } from "@/lib/agents/model";
import { createId } from "@paralleldrive/cuid2";
import { useZero } from "@reintersect/database/zero/react";
import { mutators, type queries } from "@reintersect/zero";
import { nextQueuePosition } from "@reintersect/zero/mutations";
import { useAgentPromptMutation } from "@/hooks/agents/useAgentPromptMutation";
import { buildGenerationArgs, promptContent } from "@/lib/agents/generation";

interface AgentConversationSendOptions {
  conversationId: string;
  conversation: QueryResultType<typeof queries.ai.conversation>;
  canWrite: boolean;
  providerReady: boolean;
  streamId: string | null | undefined;
  queuedMessages: QueryResultType<typeof queries.ai.queuedMessages> | undefined;
  models: ReturnType<typeof useAgentModels>["data"];
}

export const useAgentConversationSend = ({
  conversationId,
  conversation,
  canWrite,
  providerReady,
  streamId,
  queuedMessages,
  models,
}: AgentConversationSendOptions) => {
  const zero = useZero();
  const commit = useAgentPromptMutation({
    conversationId,
    organizationId: conversation?.organizationId,
  });

  return (text: string, attachmentIds: string[], blocks?: ReadonlyArray<JSONContent>) => {
    if (!(canWrite && providerReady))
      return Promise.reject(new Error("This conversation is unavailable"));
    if (streamId) {
      commit(
        () =>
          zero.mutate(
            mutators.ai.enqueueMessage({
              conversationId,
              id: createId(),
              content: promptContent(text, blocks),
              position: nextQueuePosition(queuedMessages?.at(-1)?.position ?? null),
              attachmentIds,
            }),
          ),
        text,
      );
      return Promise.resolve();
    }
    const model = models?.models.find(
      (candidate) =>
        candidate.id === conversation?.modelId &&
        candidate.provider === conversation?.modelProvider,
    );
    if (!model) return Promise.reject(new Error("Agent model unavailable"));
    commit(
      () =>
        zero.mutate(
          mutators.ai.startGeneration(
            buildGenerationArgs({
              conversationId,
              model,
              reasoningEffort: conversation?.reasoningEffort ?? undefined,
              text,
              attachmentIds,
              blocks,
            }),
          ),
        ),
      text,
    );
    return Promise.resolve();
  };
};
