import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { JSONContent } from "@tiptap/core";
import type { useAgentStream } from "@/hooks/agents/useAgentStream";
import { createId } from "@paralleldrive/cuid2";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { useEffect, useState } from "react";
import { awaitAgentMutation } from "@/lib/agents/mutation";
import { awaitAgentStreamOperation } from "@/lib/agents/streamResult";
import { runMutation } from "@/lib/runMutation";

interface RegenerateRequest {
  assistantMessageId: string;
  eventId: string;
  messagesBefore: AgentUIMessage[];
}

interface AgentTurnRewriteOptions {
  conversationId: string;
  canWrite: boolean;
  providerReady: boolean;
  isGenerating: boolean;
  latestTurnCompacted: boolean;
  lastUserEventId: string | undefined;
  persistedMessages: AgentUIMessage[];
  streamId: string | null | undefined;
  chat: ReturnType<typeof useAgentStream>;
}

export const useAgentTurnRewrite = ({
  conversationId,
  canWrite,
  providerReady,
  isGenerating,
  latestTurnCompacted,
  lastUserEventId,
  persistedMessages,
  streamId,
  chat,
}: AgentTurnRewriteOptions) => {
  const zero = useZero();
  const [regenerating, setRegenerating] = useState(false);
  const [retryRequest, setRetryRequest] = useState<RegenerateRequest | null>(null);
  const retryPending =
    !!retryRequest &&
    retryRequest.eventId === lastUserEventId &&
    canWrite &&
    providerReady &&
    !latestTurnCompacted &&
    (!isGenerating || !!streamId);

  useEffect(() => {
    if (retryRequest && lastUserEventId && retryRequest.eventId !== lastUserEventId) {
      setRetryRequest(null);
    }
  }, [retryRequest, lastUserEventId]);

  const sendRegenerate = async (request: RegenerateRequest) => {
    chat.chat.messages = request.messagesBefore;
    await awaitAgentStreamOperation({
      chat: chat.chat,
      messagesBefore: request.messagesBefore,
      run: () =>
        chat.regenerate({
          messageId: request.assistantMessageId,
          body: { streamId: createId(), assistantMessageId: createId(), eventId: request.eventId },
        }),
    });
    setRetryRequest(null);
  };

  const regenerate = async (assistantMessageId: string) => {
    if (
      !(canWrite && providerReady) ||
      regenerating ||
      retryRequest ||
      isGenerating ||
      latestTurnCompacted ||
      !lastUserEventId
    )
      return;
    setRegenerating(true);
    try {
      await awaitAgentMutation(
        zero.mutate(mutators.ai.regenerateAssistantMessage({ conversationId, assistantMessageId })),
      );
      const request = {
        assistantMessageId,
        eventId: lastUserEventId,
        messagesBefore: persistedMessages,
      };
      setRetryRequest(request);
      await sendRegenerate(request);
    } catch (error) {
      captureException(error);
      throw error;
    } finally {
      setRegenerating(false);
    }
  };

  const retry = async () => {
    if (!(retryRequest && retryPending) || regenerating) return;
    setRegenerating(true);
    try {
      if (streamId) {
        await awaitAgentStreamOperation({
          chat: chat.chat,
          messagesBefore: retryRequest.messagesBefore,
          run: () => chat.resumeStream(),
        });
        setRetryRequest(null);
        return;
      }
      await sendRegenerate(retryRequest);
    } finally {
      setRegenerating(false);
    }
  };

  const saveEditedMessage = async (options: {
    userMessageId: string;
    eventId: string;
    content: JSONContent;
  }) => {
    if (!(canWrite && providerReady)) throw new Error("Agent model provider unavailable");
    await awaitAgentMutation(
      zero.mutate(
        mutators.ai.editUserMessage({
          conversationId,
          userMessageId: options.userMessageId,
          content: options.content,
        }),
      ),
    );
    const editedMessage: AgentUIMessage = {
      id: options.userMessageId,
      role: "user",
      parts: [{ type: "data-userContent", data: options.content }],
    };
    const editIndex = persistedMessages.findIndex(
      (message) => message.id === options.userMessageId,
    );
    const committedPrefix = persistedMessages
      .slice(0, editIndex + 1)
      .map((message) => (message.id === options.userMessageId ? editedMessage : message));
    chat.chat.messages = committedPrefix;
    await awaitAgentStreamOperation({
      chat: chat.chat,
      messagesBefore: committedPrefix,
      run: () =>
        chat.sendMessage(
          {
            messageId: options.userMessageId,
            role: "user",
            parts: editedMessage.parts,
          },
          {
            body: {
              streamId: createId(),
              assistantMessageId: createId(),
              eventId: options.eventId,
            },
          },
        ),
    });
  };

  const continueResponse = (assistantMessageId: string) => {
    if (!(canWrite && providerReady) || isGenerating || latestTurnCompacted)
      return Promise.resolve();
    runMutation(
      zero.mutate(
        mutators.ai.continueGeneration({
          conversationId,
          assistantMessageId,
          streamId: createId(),
        }),
      ),
    );
    return Promise.resolve();
  };

  return { regenerate, retry, retryPending, regenerating, saveEditedMessage, continueResponse };
};
