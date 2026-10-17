import { m } from "@reintersect/copy/messages";

// i18n-ignore: the placeholder title the generation mutators persist before the agent names a chat
const STORED_NEW_CHAT_TITLE = "New Chat";

export const isUntitledConversation = (title: string | null | undefined) =>
  !title || title === STORED_NEW_CHAT_TITLE;

export const conversationTitle = (title: string | null | undefined) =>
  title && title !== STORED_NEW_CHAT_TITLE ? title : m.common_labels_new_chat();
