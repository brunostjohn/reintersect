import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ClientTools } from "@reintersect/background-jobs/ai/clientTools";
import type { AgentPendingClientPart } from "@/components/agents/AgentClientToolCard";
import type { useAgentStream } from "@/hooks/agents/useAgentStream";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { Effect } from "effect";
import { useFocusEffect } from "expo-router";
import { useCallback, useLayoutEffect, useRef } from "react";
import { AppState } from "react-native";
import { awaitAgentStreamOperation } from "@/lib/agents/streamResult";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { ConnectionsRPCClient } from "@/lib/effect/rpc";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

interface AgentClientToolOptions {
  conversationId: string;
  canWrite: boolean;
  providerReady: boolean;
  runStartedByMe: boolean;
  chat: ReturnType<typeof useAgentStream>;
  persistedMessages: AgentUIMessage[];
  pendingPart?: AgentPendingClientPart;
  pendingConnectionId: string | undefined;
  pendingToolCallId: string | undefined;
  pendingToolkitSlug: string | undefined;
}

export interface AgentClientToolResponse {
  messageId: string;
  toolCallId: string;
  toolName: "multiChoice" | "createConnection";
  output: ClientTools["multiChoice"]["output"] | ClientTools["createConnection"]["output"];
  resume: boolean;
}

const holdsCall = (messages: readonly AgentUIMessage[], toolCallId: string) =>
  messages.some((message) =>
    message.parts.some((part) => "toolCallId" in part && part.toolCallId === toolCallId),
  );

interface SeedMessagesOptions {
  persistedMessages: AgentUIMessage[];
  pendingPart: AgentPendingClientPart | undefined;
  messageId: string;
  toolCallId: string;
}

const seedMessages = ({
  persistedMessages,
  pendingPart,
  messageId,
  toolCallId,
}: SeedMessagesOptions): AgentUIMessage[] =>
  holdsCall(persistedMessages, toolCallId) || pendingPart?.toolCallId !== toolCallId
    ? persistedMessages
    : [
        ...persistedMessages.filter(({ id }) => id !== messageId),
        { id: messageId, role: "assistant", parts: [pendingPart] },
      ];

export const useAgentClientTools = ({
  conversationId,
  canWrite,
  providerReady,
  runStartedByMe,
  chat,
  persistedMessages,
  pendingPart,
  pendingConnectionId,
  pendingToolCallId,
  pendingToolkitSlug,
}: AgentClientToolOptions) => {
  const zero = useZero();
  const respondedTools = useRef(new Set<string>());
  const autoResumedTools = useRef(new Set<string>());

  const respondClientTool = async ({
    messageId,
    toolCallId,
    toolName,
    output,
    resume,
  }: AgentClientToolResponse) => {
    if (!(canWrite && runStartedByMe))
      throw new Error("Client tool is not available to this member");
    if (resume && !providerReady) throw new Error("Agent model provider unavailable");
    if (respondedTools.current.has(toolCallId)) return;
    respondedTools.current.add(toolCallId);
    try {
      if (!resume) {
        void observeMutation(() =>
          zero.mutate(
            mutators.ai.rejectClientTool({ conversationId, messageId, toolCallId, toolName }),
          ),
        ).confirmed.then((confirmed) => {
          if (confirmed) return;
          respondedTools.current.delete(toolCallId);
          showToast({ kind: "error", title: m.mobile_agent_client_tool_failed() });
        });
        return;
      }
      if (!holdsCall(chat.chat.messages, toolCallId))
        chat.chat.messages = seedMessages({
          persistedMessages,
          pendingPart,
          messageId,
          toolCallId,
        });
      const unansweredMessages = chat.chat.messages;
      await awaitAgentStreamOperation({
        chat: chat.chat,
        messagesBefore: unansweredMessages,
        run: async () => {
          await chat.addToolOutput({ tool: toolName, toolCallId, output } as Parameters<
            typeof chat.addToolOutput
          >[0]);
          await chat.sendMessage(undefined, {
            body: { clientToolResult: { messageId, toolCallId, toolName, output } },
          });
        },
      });
    } catch (error) {
      respondedTools.current.delete(toolCallId);
      throw error;
    }
  };

  const respondClientToolRef = useRef(respondClientTool);

  useLayoutEffect(() => {
    respondClientToolRef.current = respondClientTool;
  });

  useFocusEffect(
    useCallback(() => {
      if (
        !(
          canWrite &&
          providerReady &&
          runStartedByMe &&
          pendingConnectionId &&
          pendingToolCallId &&
          pendingToolkitSlug
        )
      )
        return;
      const checkConnection = () => {
        if (autoResumedTools.current.has(pendingToolCallId)) return;
        void ReintersectClientRuntime.runPromise(
          Effect.flatMap(ConnectionsRPCClient, (client) => client.ListConnections()),
        )
          .then((connections) => {
            if (
              autoResumedTools.current.has(pendingToolCallId) ||
              !connections.some(
                (connection) =>
                  connection.toolkitSlug === pendingToolkitSlug && connection.status === "ACTIVE",
              )
            )
              return;
            autoResumedTools.current.add(pendingToolCallId);
            return respondClientToolRef.current({
              messageId: pendingConnectionId,
              toolCallId: pendingToolCallId,
              toolName: "createConnection",
              output: { toolkitSlug: pendingToolkitSlug, outcome: "connected" },
              resume: true,
            });
          })
          .catch(captureException);
      };
      checkConnection();
      const listener = AppState.addEventListener("change", (state) => {
        if (state !== "active") return;
        autoResumedTools.current.delete(pendingToolCallId);
        checkConnection();
      });
      return () => listener.remove();
    }, [
      canWrite,
      providerReady,
      runStartedByMe,
      pendingConnectionId,
      pendingToolCallId,
      pendingToolkitSlug,
    ]),
  );

  return respondClientTool;
};
