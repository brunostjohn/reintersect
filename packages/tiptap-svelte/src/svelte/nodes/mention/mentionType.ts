import type { Mentionable } from "@reintersect/tiptap/isomorphic";

export type MentionDisplayType = Mentionable | "unknown";

export const normalizeMentionType = (type?: string | null): MentionDisplayType => {
  if (type === "person") return "person";
  if (type === "circle") return "circle";
  if (type === "post") return "post";
  if (type === "agentConversation") return "agentConversation";
  if (type === "reintersect") return "reintersect";
  if (type === "app") return "app";
  return "unknown";
};
