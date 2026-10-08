import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { JSONContent } from "@tiptap/core";
import type { useAgentStream } from "@/hooks/agents/useAgentStream";
import type { useAgentModels } from "@/lib/agents/model";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { nextQueuePosition } from "@reintersect/zero/mutations";
import { captureException } from "@sentry/react-native";
import { Effect } from "effect";
import { useState } from "react";
import { buildGenerationArgs } from "@/lib/agents/generation";
import { awaitAgentMutation } from "@/lib/agents/mutation";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { showToast } from "@/lib/toast";

interface AgentAdvancedActionOptions {
  conversation: QueryResultType<typeof queries.ai.conversation>;
  conversationId: string;
  canWrite: boolean;
  providerReady: boolean;
  isGenerating: boolean;
  chat: ReturnType<typeof useAgentStream>;
  pendingClientTool: boolean;
  hasHistory: boolean;
  queuePosition: string | null;
  models: ReturnType<typeof useAgentModels>["data"];
}

export const useAgentAdvancedActions = ({
  conversation,
  conversationId,
  canWrite,
  providerReady,
  isGenerating,
  chat,
  pendingClientTool,
  hasHistory,
  queuePosition,
  models,
}: AgentAdvancedActionOptions) => {
  const zero = useZero();
  const [stopping, setStopping] = useState(false);

  const stopGeneration = async () => {
    if (stopping) return;
    setStopping(true);
    try {
      await ReintersectClientRuntime.runPromise(
        Effect.flatMap(APIClient, (client) =>
          client.Chat.stopGeneration({ path: { id: conversationId } }),
        ),
      );
      await chat.stop();
    } catch (error) {
      captureException(error);
      showToast({
        title: m.agents_native_stream_failed(),
        detail: m.common_feedback_please_try_again(),
        kind: "error",
      });
    } finally {
      setStopping(false);
    }
  };

  const steerMessage = async (
    text: string,
    attachmentIds: string[],
    blocks?: ReadonlyArray<JSONContent>,
  ) => {
    if (!(canWrite && providerReady && isGenerating) || stopping)
      throw new Error("This response is not active");
    const model = models?.models.find(
      (candidate) =>
        candidate.id === conversation?.modelId &&
        candidate.provider === conversation?.modelProvider,
    );
    if (!model) throw new Error("Agent model unavailable");
    await awaitAgentMutation(
      zero.mutate(
        mutators.ai.steerGeneration({
          ...buildGenerationArgs({
            conversationId,
            model,
            reasoningEffort: conversation?.reasoningEffort ?? undefined,
            text,
            attachmentIds,
            blocks,
          }),
          queueRowId: createId(),
        }),
      ),
    );
  };

  const compact = async () => {
    if (!(canWrite && providerReady && conversation && hasHistory)) return;
    if (pendingClientTool) {
      showToast({ title: m.agents_compact_pending_question(), kind: "error" });
      return;
    }
    if (!(conversation.modelId && conversation.modelProvider))
      throw new Error("Agent model unavailable");
    if (isGenerating) {
      await awaitAgentMutation(
        zero.mutate(
          mutators.ai.enqueueCompaction({
            conversationId,
            id: createId(),
            position: nextQueuePosition(queuePosition),
            participantId: createId(),
          }),
        ),
      );
      return;
    }
    await awaitAgentMutation(
      zero.mutate(
        mutators.ai.compactConversation({
          conversationId,
          systemEventId: createId(),
          eventId: createUlid(Date.now()),
          participantId: createId(),
          modelProvider: conversation.modelProvider,
          modelId: conversation.modelId,
          reasoningEffort: conversation.reasoningEffort ?? undefined,
        }),
      ),
    );
  };

  return { steerMessage, compact, stopGeneration, stopping };
};
