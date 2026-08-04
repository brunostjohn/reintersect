import type { MemberAgentConversationMessage } from "@reintersect/database";
import type { UIMessage } from "ai";
import { Array, pipe } from "effect";

export const dbMessagesToUiMessages = (messages: MemberAgentConversationMessage[]) =>
  pipe(
    messages,
    Array.map(({ message }) => message as UIMessage),
  );
