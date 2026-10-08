import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import { Chat, useChat } from "@ai-sdk/react";
import { captureException } from "@sentry/react-native";
import { DefaultChatTransport } from "ai";
import { Array, Option, Schema } from "effect";
import { fetch as expoFetch } from "expo/fetch";
import { useEffect, useMemo, useRef } from "react";
import { appendLiveAnchor, type LiveAnchor, StreamCursorPart } from "@/lib/agents/liveParts";
import { auth } from "@/lib/auth";
import { API_URL } from "@/lib/constants";

const NO_ANCHORS: readonly LiveAnchor[] = [];

const AWAIT_STREAM_QUERY = "?wait=1";

const decodeCursor = Schema.decodeUnknownOption(StreamCursorPart);

interface StreamModel {
  modelId: string | undefined;
  modelProvider: (typeof ModelProviderSchema)["Type"] | undefined;
  reasoningEffort: ReasoningEffort | undefined;
}

export const useAgentStream = (conversationId: string, model: StreamModel) => {
  const modelRef = useRef(model);
  modelRef.current = model;
  const anchors = useRef(new Map<string, readonly LiveAnchor[]>());
  const chat = useMemo(() => {
    anchors.current = new Map();
    const instance: Chat<AgentUIMessage> = new Chat<AgentUIMessage>({
      id: conversationId,
      transport: new DefaultChatTransport<AgentUIMessage>({
        api: `${API_URL}/chat`,
        credentials: "include",
        prepareSendMessagesRequest: ({ id, messages, body }) => ({
          body: {
            id,
            message: messages.at(-1),
            modelId: modelRef.current.modelId,
            modelProvider: modelRef.current.modelProvider,
            reasoningEffort: modelRef.current.reasoningEffort,
            ...body,
          },
        }),
        headers: () => ({
          cookie: auth.getCookie(),
          "x-reintersect-product": "mobile",
        }),
        fetch: expoFetch as unknown as typeof globalThis.fetch,
        prepareReconnectToStreamRequest: ({ id }) => ({
          api: `${API_URL}/chat/stream/${id}${AWAIT_STREAM_QUERY}`,
          credentials: "include",
        }),
      }),
      onError: captureException,
      onData: (part) =>
        Option.map(decodeCursor(part), ({ data: { messageId, partIndex } }) => {
          const rawIndex = Option.match(
            Array.findLast(instance.messages, ({ id }) => id === messageId),
            { onNone: () => 0, onSome: ({ parts }) => parts.length },
          );

          anchors.current.set(
            messageId,
            appendLiveAnchor(anchors.current.get(messageId) ?? NO_ANCHORS, {
              rawIndex,
              partIndex,
            }),
          );
        }),
    });

    return instance;
  }, [conversationId]);
  const state = useChat({ chat });

  useEffect(() => () => void chat.stop(), [chat]);
  return {
    ...state,
    chat,
    anchorsFor: (messageId: string) => anchors.current.get(messageId) ?? NO_ANCHORS,
  };
};
