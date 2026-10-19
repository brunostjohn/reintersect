import type { Mentionable } from "./types";

export type AgentMentionType = "person" | "circle" | "conversation";

const AGENT_MENTION_TYPE_BY_MENTIONABLE = {
  person: "person",
  circle: "circle",
  post: "conversation",
  agentConversation: "conversation",
} as const satisfies Partial<Record<Mentionable, AgentMentionType>>;

const MENTIONABLE_BY_AGENT_MENTION_TYPE = {
  person: "person",
  circle: "circle",
  conversation: "post",
} as const satisfies Record<AgentMentionType, Mentionable>;

const isMentionable = (value: string): value is keyof typeof AGENT_MENTION_TYPE_BY_MENTIONABLE =>
  value in AGENT_MENTION_TYPE_BY_MENTIONABLE;

const isAgentMentionType = (value: string): value is AgentMentionType =>
  value in MENTIONABLE_BY_AGENT_MENTION_TYPE;

export const toMentionable = (agentMentionType: string) =>
  isAgentMentionType(agentMentionType)
    ? MENTIONABLE_BY_AGENT_MENTION_TYPE[agentMentionType]
    : undefined;

const escapeAttributeValue = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

interface SerializeAgentMentionOptions {
  itemType: string;
  id: string;
  label?: string | null;
}

export const serializeAgentMention = ({ itemType, id, label }: SerializeAgentMentionOptions) => {
  if (!isMentionable(itemType)) return undefined;

  const type = AGENT_MENTION_TYPE_BY_MENTIONABLE[itemType];
  const labelAttribute = label ? ` label="${escapeAttributeValue(label)}"` : "";

  return `<Mention type="${type}" id="${escapeAttributeValue(id)}"${labelAttribute} />`;
};
