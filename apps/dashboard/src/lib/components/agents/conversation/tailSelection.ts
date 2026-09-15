import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ChatStatus } from "ai";
import { isPendingClientToolPart } from "$lib/components/agents/hooks";
import { isMoreAdvanced } from "$lib/components/agents/model";

interface RenderLastFromChatOptions {
  lastChatMessage: AgentUIMessage | undefined;
  chatStatus: ChatStatus;
  uiMessages: readonly AgentUIMessage[];
}

interface RenderPenultimateFromChatOptions {
  renderLastFromChat: boolean;
  penultimateChatMessage: AgentUIMessage | undefined;
  uiMessages: readonly AgentUIMessage[];
}

interface NewestMessagesOptions {
  uiMessages: readonly AgentUIMessage[];
  chatRendered: ReadonlyMap<string, AgentUIMessage>;
}

export const shouldRenderLastFromChat = ({
  lastChatMessage,
  chatStatus,
  uiMessages,
}: RenderLastFromChatOptions) => {
  if (lastChatMessage === undefined) return false;

  const lastZeroMessage = uiMessages[uiMessages.length - 1];

  if (lastChatMessage.role === "user") {
    return lastZeroMessage?.id !== lastChatMessage.id;
  }
  if (chatStatus === "submitted" || chatStatus === "streaming") return true;
  if (lastZeroMessage?.id !== lastChatMessage.id) return true;

  return isMoreAdvanced(lastChatMessage, lastZeroMessage);
};

export const shouldRenderPenultimateFromChat = ({
  renderLastFromChat,
  penultimateChatMessage,
  uiMessages,
}: RenderPenultimateFromChatOptions) => {
  if (!renderLastFromChat) return false;
  if (penultimateChatMessage?.role !== "user") return false;

  return (
    uiMessages[uiMessages.length - 1]?.id !== penultimateChatMessage.id &&
    uiMessages[uiMessages.length - 2]?.id !== penultimateChatMessage.id
  );
};

export const selectNewestMessages = ({ uiMessages, chatRendered }: NewestMessagesOptions) => {
  const tail = Array.from(chatRendered.values());
  const lastIdWithRole = (role: AgentUIMessage["role"]) =>
    tail.findLast((message) => message.role === role)?.id ??
    uiMessages.findLast((message) => message.role === role && !chatRendered.has(message.id))?.id;

  return {
    lastUserMessageId: lastIdWithRole("user"),
    lastAssistantMessageId: lastIdWithRole("assistant"),
    lastRenderedMessage: tail.at(-1) ?? uiMessages.at(-1),
  };
};

export const isAwaitingUserResponse = (lastRenderedMessage: AgentUIMessage | undefined) =>
  lastRenderedMessage?.role === "assistant" &&
  lastRenderedMessage.parts.some(isPendingClientToolPart);
