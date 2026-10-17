import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import { Chat, useChat } from "@ai-sdk/react";
import { captureException } from "@sentry/react-native";
import { DefaultChatTransport } from "ai";
import { Array, Option, Schema } from "effect";
import { fetch as expoFetch } from "expo/fetch";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { appendLiveAnchor, type LiveAnchor, StreamCursorPart } from "@/lib/agents/liveParts";
import { STREAM_FRAME_MS } from "@/lib/agents/streamFade";
import { auth } from "@/lib/auth";
import { API_URL } from "@/lib/constants";

const NO_ANCHORS: readonly LiveAnchor[] = [];

const decodeCursor = Schema.decodeUnknownOption(StreamCursorPart);

interface AgentStreamOptions {
  modelId: string | undefined;
  modelProvider: (typeof ModelProviderSchema)["Type"] | undefined;
  reasoningEffort: ReasoningEffort | undefined;
  resumeQuery: () => string;
}

export const useAgentStream = (conversationId: string, options: AgentStreamOptions) => {
  const optionsRef = useRef(options);
  const { chat, anchors } = useMemo(() => {
    const liveAnchors = new Map<string, readonly LiveAnchor[]>();
    const instance: Chat<AgentUIMessage> = new Chat<AgentUIMessage>({
      id: conversationId,
      transport: new DefaultChatTransport<AgentUIMessage>({
        api: `${API_URL}/chat`,
        credentials: "include",
        prepareSendMessagesRequest: ({ id, messages, body }) => ({
          body: {
            id,
            message: messages.at(-1),
            modelId: optionsRef.current.modelId,
            modelProvider: optionsRef.current.modelProvider,
            reasoningEffort: optionsRef.current.reasoningEffort,
            ...body,
          },
        }),
        headers: () => ({
          cookie: auth.getCookie(),
          "x-reintersect-product": "mobile",
        }),
        fetch: expoFetch as unknown as typeof globalThis.fetch,
        prepareReconnectToStreamRequest: ({ id }) => ({
          api: `${API_URL}/chat/stream/${id}${optionsRef.current.resumeQuery()}`,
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

          liveAnchors.set(
            messageId,
            appendLiveAnchor(liveAnchors.get(messageId) ?? NO_ANCHORS, {
              rawIndex,
              partIndex,
            }),
          );
        }),
    });

    return { chat: instance, anchors: liveAnchors };
  }, [conversationId]);
  const state = useChat({ chat, throttle: STREAM_FRAME_MS });

  useLayoutEffect(() => {
    optionsRef.current = options;
  });

  useEffect(() => () => void chat.stop(), [chat]);
  return {
    ...state,
    chat,
    anchorsFor: (messageId: string) => anchors.get(messageId) ?? NO_ANCHORS,
  };
};
