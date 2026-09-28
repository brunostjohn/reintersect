import type { JSONContent } from "@tiptap/core";
import type { ConversationEventReply } from "$lib/components/teams/postView/types";
import { mentionsReintersect } from "@reintersect/tiptap/isomorphic";

export const isAgentThread = (reply: Pick<ConversationEventReply, "author" | "content">) =>
  reply.author?.kind === "agent" || mentionsReintersect(reply.content as JSONContent);
