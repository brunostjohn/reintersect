/** @jsxImportSource react */
import { m } from "@reintersect/copy/messages";
import { ChatDividerLine } from "./ChatDividerLine";

export const ChatUnreadDivider = () => (
  <ChatDividerLine
    label={m.common_labels_new_badge()}
    strong
    accessibilityLabel={m.circle_chat_stream_unread_label()}
    testID="chatUnreadDivider"
  />
);
