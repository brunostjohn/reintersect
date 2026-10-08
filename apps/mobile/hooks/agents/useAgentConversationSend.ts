import type { QueryResultType } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import type { useAgentModels } from "@/lib/agents/model";
import { createId } from "@paralleldrive/cuid2";
import { useZero } from "@reintersect/database/zero/react";
import { mutators, type queries } from "@reintersect/zero";
import { nextQueuePosition } from "@reintersect/zero/mutations";
import { buildGenerationArgs, promptContent } from "@/lib/agents/generation";
import { awaitAgentMutation } from "@/lib/agents/mutation";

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
  return async (text: string, attachmentIds: string[], blocks?: ReadonlyArray<JSONContent>) => {
    if (!(canWrite && providerReady)) throw new Error("This conversation is unavailable");
    if (streamId) {
      await awaitAgentMutation(
        zero.mutate(
          mutators.ai.enqueueMessage({
            conversationId,
            id: createId(),
            content: promptContent(text, blocks),
            position: nextQueuePosition(queuedMessages?.at(-1)?.position ?? null),
            attachmentIds,
          }),
        ),
      );
      return;
    }
    const model = models?.models.find(
      (candidate) =>
        candidate.id === conversation?.modelId &&
        candidate.provider === conversation?.modelProvider,
    );
    if (!model) throw new Error("Agent model unavailable");
    await awaitAgentMutation(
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
    );
  };
};
