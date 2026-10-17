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
import { useAgentPromptMutation } from "@/hooks/agents/useAgentPromptMutation";
import { buildGenerationArgs } from "@/lib/agents/generation";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { runMutation } from "@/lib/runMutation";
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
  const commitPrompt = useAgentPromptMutation({
    conversationId,
    organizationId: conversation?.organizationId,
  });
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

  const steerMessage = (
    text: string,
    attachmentIds: string[],
    blocks?: ReadonlyArray<JSONContent>,
  ) => {
    if (!(canWrite && providerReady && isGenerating) || stopping)
      return Promise.reject(new Error("This response is not active"));
    const model = models?.models.find(
      (candidate) =>
        candidate.id === conversation?.modelId &&
        candidate.provider === conversation?.modelProvider,
    );
    if (!model) return Promise.reject(new Error("Agent model unavailable"));
    commitPrompt(
      () =>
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
      text,
    );
    return Promise.resolve();
  };

  const compact = () => {
    if (!(canWrite && providerReady && conversation && hasHistory)) return Promise.resolve();
    if (pendingClientTool) {
      showToast({ title: m.agents_compact_pending_question(), kind: "error" });
      return Promise.resolve();
    }
    if (!(conversation.modelId && conversation.modelProvider))
      return Promise.reject(new Error("Agent model unavailable"));
    if (isGenerating) {
      runMutation(
        zero.mutate(
          mutators.ai.enqueueCompaction({
            conversationId,
            id: createId(),
            position: nextQueuePosition(queuePosition),
            participantId: createId(),
          }),
        ),
        { title: m.agents_compact_queue_failed() },
      );
      return Promise.resolve();
    }
    runMutation(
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
      { title: m.agents_compact_failed() },
    );
    return Promise.resolve();
  };

  return { steerMessage, compact, stopGeneration, stopping };
};
