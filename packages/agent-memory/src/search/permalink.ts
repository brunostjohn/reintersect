import type { AgentCodingSessionHost, Prisma } from "@reintersect/database";
import type { MemorySourceKind } from "#schema/index";
import type { MemorySourceLinkKind } from "./types";
import {
  chatMessagePath,
  getAgentConversationPermalink,
  getCallRecapPermalink,
  getConversationPermalink,
  getReplyPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Match, Option } from "effect";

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

export interface MemoryPostLink {
  readonly id: string;
  readonly team: { readonly slug: string };
}

export interface MemoryCallPostLink extends MemoryPostLink {
  readonly aiGeneratedTitle: string | null;
}

export interface MemoryCallLink {
  readonly id: string;
  readonly title: string | null;
  readonly post: MemoryCallPostLink | null;
}

export interface MemoryAppInstallLink {
  readonly app: { readonly name: string };
}

export interface MemoryStoryLink {
  readonly id: string;
  readonly emoji: string | null;
  readonly title: string;
}

export interface MemoryProvenanceLink {
  readonly sourceKind: MemorySourceKind;
  readonly codingSession: MemoryCodingSessionLink | null;
  readonly connectorResource?: MemoryConnectorResourceLink | null;
  readonly conversation: { readonly id: string; readonly title: string | null } | null;
  readonly post: MemoryPostLink | null;
  readonly reply: {
    readonly id: string;
    readonly repliesToId: string | null;
    readonly team?: { readonly slug: string } | null;
  } | null;
  readonly call: MemoryCallLink | null;
  readonly callSegmentSeq?: number | null;
  readonly callSegmentStartMs?: number | null;
  readonly externalRef?: string | null;
  readonly externalUrl?: string | null;
  readonly externalTitle?: string | null;
  readonly appInstall?: MemoryAppInstallLink | null;
  readonly story?: MemoryStoryLink | null;
}

export const MEMORY_APP_SOURCE_SELECT = {
  externalTitle: true,
  appInstall: { select: { app: { select: { name: true } } } },
} as const satisfies Prisma.AgentMemoryProvenanceSelect;

export const MEMORY_STORY_SOURCE_SELECT = {
  story: { select: { id: true, emoji: true, title: true } },
} as const satisfies Prisma.AgentMemoryProvenanceSelect;

export const MEMORY_SOURCE_LINK_SELECT = {
  sourceKind: true,
  externalRef: true,
  externalUrl: true,
  ...MEMORY_APP_SOURCE_SELECT,
  ...MEMORY_STORY_SOURCE_SELECT,
  quote: true,
  observedAt: true,
  codingSession: { select: { host: true, repositoryFullName: true } },
  connectorResource: { select: { state: true, syncedAt: true, title: true, url: true } },
  conversation: { select: { id: true, title: true } },
  post: { select: { id: true, team: { select: { slug: true } } } },
  reply: { select: { id: true, repliesToId: true, team: { select: { slug: true } } } },
  callSegmentSeq: true,
  callSegmentStartMs: true,
  call: {
    select: {
      id: true,
      title: true,
      post: { select: { id: true, aiGeneratedTitle: true, team: { select: { slug: true } } } },
    },
  },
} as const satisfies Prisma.AgentMemoryProvenanceSelect;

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

const DEFAULT_APP_LABEL = "an app";

const STORY_SOURCE_LABEL = "Story";

const UNTITLED_STORY_LABEL = "Untitled story";

const STORY_PASSAGE_HASH_PREFIX = "block-";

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
  call: { link: "call", label: "Call" },
  connector: { link: "connector", label: null },
  fileUpload: { link: "document", label: "Document" },
  directMessage: { link: "directMessage", label: "Direct message" },
  app: { link: "app", label: null },
  storyEdit: { link: "story", label: null },
} as const satisfies Record<MemorySourceKind, MemorySourceView>;

export const memorySourceLinkKind = (sourceKind: MemorySourceKind) => SOURCE_VIEW[sourceKind].link;

const CALL_CITATION_SOURCE = "citation";

const callPermalink = (call: MemoryCallLink, segment: number | null | undefined) =>
  Option.map(Option.fromNullable(call.post), (post) =>
    getCallRecapPermalink({
      origin: appUrl,
      callId: call.id,
      postId: post.id,
      teamSlug: post.team.slug,
      segment,
      source: CALL_CITATION_SOURCE,
    }),
  );

export interface StoryPassagePermalinkOptions {
  readonly storyId: string;
  readonly blockId: string | null;
}

export const storyPassagePermalink = ({ storyId, blockId }: StoryPassagePermalinkOptions) => {
  const story = new URL(`/stories/${encodeURIComponent(storyId)}`, appUrl).toString();

  return blockId === null
    ? story
    : `${story}#${STORY_PASSAGE_HASH_PREFIX}${encodeURIComponent(blockId)}`;
};

const storyEditPermalink = ({ externalUrl, story }: MemoryProvenanceLink) =>
  Option.map(
    Option.fromNullable(story),
    ({ id }) => externalUrl ?? storyPassagePermalink({ storyId: id, blockId: null }),
  );

export const memorySourcePermalink = (link: MemoryProvenanceLink) => {
  const { call, callSegmentSeq, connectorResource, conversation, externalUrl, post, reply } = link;

  if (link.sourceKind === "storyEdit") return storyEditPermalink(link);

  const synced = syncedResource(connectorResource);

  if (Option.isSome(synced)) return Option.some(synced.value.url);

  if (externalUrl !== null && externalUrl !== undefined) return Option.some(externalUrl);

  if (conversation !== null)
    return Option.some(
      getAgentConversationPermalink({ origin: appUrl, conversationId: conversation.id }),
    );
  if (call !== null) return callPermalink(call, callSegmentSeq);
  if (post === null) {
    return Option.map(
      Option.flatMap(Option.fromNullable(reply), ({ id, team }) =>
        Option.map(Option.fromNullable(team), ({ slug }) => ({ messageId: id, teamSlug: slug })),
      ),
      (path) => new URL(chatMessagePath(path), appUrl).toString(),
    );
  }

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

const appSourceLabel = ({ appInstall, externalTitle }: MemoryProvenanceLink) =>
  `${externalTitle ?? "Remembered"} via ${appInstall?.app.name ?? DEFAULT_APP_LABEL}`;

const storyName = ({ emoji, title }: MemoryStoryLink) => {
  const name = title.trim().length === 0 ? UNTITLED_STORY_LABEL : title.trim();
  const glyph = emoji?.trim() ?? "";

  return glyph.length === 0 ? name : `${glyph} ${name}`;
};

const storySourceLabel = ({ story }: MemoryProvenanceLink) =>
  story === null || story === undefined
    ? STORY_SOURCE_LABEL
    : `${STORY_SOURCE_LABEL} · ${storyName(story)}`;

const connectorResourceLabel = (resource: MemoryConnectorResourceLink) =>
  resource.state === null ? resource.title : `${resource.title} (${resource.state})`;

const pad = (value: number) => value.toString().padStart(2, "0");

const callOffsetLabel = (offsetMs: number) => {
  const totalSeconds = Math.max(0, Math.floor(offsetMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return hours === 0 ? `${minutes}:${pad(seconds)}` : `${hours}:${pad(minutes)}:${pad(seconds)}`;
};

const callLabel = (call: MemoryCallLink, startMs: number | null | undefined) =>
  [
    SOURCE_VIEW.call.label,
    call.title ?? call.post?.aiGeneratedTitle ?? DEFAULT_CONVERSATION_LABEL,
    ...(startMs === null || startMs === undefined ? [] : [callOffsetLabel(startMs)]),
  ].join(" · ");

const standardLabel = (link: MemoryProvenanceLink) =>
  SOURCE_VIEW[link.sourceKind].label ?? link.conversation?.title ?? fallbackLabel(link);

export const memorySourceLabel = (link: MemoryProvenanceLink) =>
  Match.value(link.sourceKind).pipe(
    Match.when("connector", () =>
      Option.match(syncedResource(link.connectorResource), {
        onNone: () => connectorLabel(link.externalRef),
        onSome: connectorResourceLabel,
      }),
    ),
    Match.when("call", () =>
      link.call === null ? standardLabel(link) : callLabel(link.call, link.callSegmentStartMs),
    ),
    Match.when("app", () => appSourceLabel(link)),
    Match.when("storyEdit", () => storySourceLabel(link)),
    Match.orElse(() => standardLabel(link)),
  );
