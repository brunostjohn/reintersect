import type { AgentCodingSessionHost } from "@reintersect/database";
import type { MemorySourceKind } from "#schema/index";
import type { MemorySourceLinkKind } from "./types";
import {
  getAgentConversationPermalink,
  getConversationPermalink,
  getReplyPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Option } from "effect";

export interface MemoryCodingSessionLink {
  readonly host: AgentCodingSessionHost;
  readonly repositoryFullName: string | null;
}

export interface MemoryConnectorResourceLink {
  readonly state: string | null;
  readonly syncedAt: Date | null;
  readonly title: string;
  readonly url: string;
}

export interface MemoryProvenanceLink {
  readonly sourceKind: MemorySourceKind;
  readonly codingSession: MemoryCodingSessionLink | null;
  readonly connectorResource?: MemoryConnectorResourceLink | null;
  readonly conversation: { readonly id: string; readonly title: string | null } | null;
  readonly post: { readonly id: string; readonly team: { readonly slug: string } } | null;
  readonly reply: { readonly id: string; readonly repliesToId: string | null } | null;
  readonly externalRef?: string | null;
  readonly externalUrl?: string | null;
}

const syncedResource = (resource: MemoryConnectorResourceLink | null | undefined) =>
  Option.filter(Option.fromNullable(resource), ({ syncedAt }) => syncedAt !== null);

const CODING_SESSION_HOST_LABEL = {
  claudeCode: "Claude Code",
  cursor: "Cursor",
  codex: "Codex",
  opencode: "OpenCode",
  other: "Coding agent",
} as const satisfies Record<AgentCodingSessionHost, string>;

const memoryCodingSessionLabel = ({ host, repositoryFullName }: MemoryCodingSessionLink) =>
  `${CODING_SESSION_HOST_LABEL[host]} session${repositoryFullName === null ? "" : ` in ${repositoryFullName}`}`;

const DEFAULT_CONVERSATION_LABEL = "Conversation";

const DEFAULT_CONNECTOR_LABEL = "Connector";

const GITHUB_PULL_REQUEST_PREFIX = "github:pr:";

const LINEAR_ISSUE_PREFIX = "linear:issue:";

const GRANOLA_PREFIX = "granola:";

const MEETING_DAY_PATTERN = /:(\d{4}-\d{2}-\d{2})$/u;

const connectorLabel = (externalRef: string | null | undefined) => {
  if (externalRef === null || externalRef === undefined) return DEFAULT_CONNECTOR_LABEL;

  if (externalRef.startsWith(GITHUB_PULL_REQUEST_PREFIX)) {
    return `Pull request ${externalRef.slice(GITHUB_PULL_REQUEST_PREFIX.length)}`;
  }

  if (externalRef.startsWith(LINEAR_ISSUE_PREFIX)) {
    return `Linear issue ${externalRef.slice(LINEAR_ISSUE_PREFIX.length)}`;
  }

  if (!externalRef.startsWith(GRANOLA_PREFIX)) return DEFAULT_CONNECTOR_LABEL;

  const day = MEETING_DAY_PATTERN.exec(externalRef);

  return day === null ? "Meeting notes" : `Meeting on ${day[1]}`;
};

interface MemorySourceView {
  readonly link: MemorySourceLinkKind;
  readonly label: string | null;
}

const SOURCE_VIEW = {
  agentConversation: { link: "conversation", label: null },
  manual: { link: "conversation", label: null },
  codingCommand: { link: "command", label: "Command output" },
  codingSession: { link: "codingSession", label: null },
  post: { link: "post", label: DEFAULT_CONVERSATION_LABEL },
  reply: { link: "reply", label: "Reply" },
  decision: { link: "decision", label: "Decision" },
  connector: { link: "connector", label: null },
  fileUpload: { link: "document", label: "Document" },
} as const satisfies Record<MemorySourceKind, MemorySourceView>;

export const memorySourceLinkKind = (sourceKind: MemorySourceKind) => SOURCE_VIEW[sourceKind].link;

export const memorySourcePermalink = ({
  connectorResource,
  conversation,
  externalUrl,
  post,
  reply,
}: MemoryProvenanceLink) => {
  const synced = syncedResource(connectorResource);

  if (Option.isSome(synced)) return Option.some(synced.value.url);

  if (externalUrl !== null && externalUrl !== undefined) return Option.some(externalUrl);

  if (conversation !== null)
    return Option.some(
      getAgentConversationPermalink({ origin: appUrl, conversationId: conversation.id }),
    );

  if (post === null) return Option.none<string>();

  return Option.some(
    reply === null
      ? getConversationPermalink({ origin: appUrl, postId: post.id, teamSlug: post.team.slug })
      : getReplyPermalink({
          origin: appUrl,
          parentReplyId: reply.repliesToId,
          postId: post.id,
          replyId: reply.id,
          teamSlug: post.team.slug,
        }),
  );
};

const fallbackLabel = ({ codingSession, conversation, sourceKind }: MemoryProvenanceLink) => {
  if (codingSession !== null) return memoryCodingSessionLabel(codingSession);

  return sourceKind === "manual" && conversation === null
    ? "Remembered"
    : DEFAULT_CONVERSATION_LABEL;
};

const connectorResourceLabel = (resource: MemoryConnectorResourceLink) =>
  resource.state === null ? resource.title : `${resource.title} (${resource.state})`;

export const memorySourceLabel = (link: MemoryProvenanceLink) =>
  link.sourceKind === "connector"
    ? Option.match(syncedResource(link.connectorResource), {
        onNone: () => connectorLabel(link.externalRef),
        onSome: connectorResourceLabel,
      })
    : (SOURCE_VIEW[link.sourceKind].label ?? link.conversation?.title ?? fallbackLabel(link));
