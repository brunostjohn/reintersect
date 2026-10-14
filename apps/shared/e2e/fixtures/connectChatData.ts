import { deriveConnectKey } from "@reintersect/effect/utils";

const pad = (index: number) => String(index).padStart(2, "0");

export const CONNECT_CHAT_CONNECTION_ID = "e2e-share-chat";

export const CONNECT_CHAT_TEAM_ID = "e2e-share-chat-circle";

export const CONNECT_CHAT_HOST_PEER_ID = "e2e-share-chat-host";

export const CONNECT_CHAT_SLACK_PEER_ID = "e2e-share-chat-slack";

export const CONNECT_CHAT_CIRCLE_NAME = "Lumen launch chat";

export const CONNECT_CHAT_CIRCLE_SLUG = "e2e-share-chat-lumen";

export const CONNECT_CHAT_LINK_NONCE = "e2eShareChatLinkNonceKeepsTheChatKeyStable000";

export const CONNECT_CHAT_KEY = deriveConnectKey({
  nonce: CONNECT_CHAT_LINK_NONCE,
  connectionId: CONNECT_CHAT_CONNECTION_ID,
});

export const CONNECT_CHAT_VIEWER_TOKEN = "e2eShareChatViewerTokenKeepsTheChatSessionStable00";

export const CONNECT_CHAT_MESSAGE_COUNT = 80;

export const CONNECT_CHAT_LINKED_MESSAGE = 5;

export const connectChatMessageId = (index: number) => `e2e-share-chat-message-${pad(index)}`;

export const connectChatMessageText = (index: number) =>
  `Pilot note ${pad(index)}: the rollout stays on schedule.`;

export const CONNECT_CHAT_CONVERSATION_ID = "e2e-share-chat-conversation";

export const CONNECT_CHAT_CONVERSATION_TITLE = "What ships in the pilot's first week";

export const CONNECT_CHAT_FILED_COUNT = 3;

export const connectChatFiledId = (index: number) => `e2e-share-chat-filed-${pad(index)}`;

export const connectChatFiledText = (index: number) =>
  `Scope point ${pad(index)} is agreed for the first week.`;

export const CONNECT_CHAT_INTERNAL_ID = "e2e-share-chat-internal";

export const CONNECT_CHAT_INTERNAL_TEXT = "Internal only: Lumen's renewal is not signed yet.";

export const CONNECT_CHAT_AGENT_MESSAGE_ID = "e2e-share-chat-agent";

export const CONNECT_CHAT_AGENT_TEXT = "Reintersect checked the tracker and found two open items.";
