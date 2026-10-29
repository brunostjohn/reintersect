import type { JsonValue } from "@reintersect/database";
import type { StoryPhase } from "#schema/stories";
import type { FilePreviewKind } from "./filePreviewKind";
import { CallSummaryItemKindSchema } from "@reintersect/calls";
import { Option, Schema } from "effect";
import indexDefinitions from "./meilisearch-index-definitions.json" with { type: "json" };
import {
  type MeiliIndexNameSchema,
  MeilisearchIndexDefinitionsSchema,
} from "./meilisearchManifest";

const STRICT_PARSE_OPTIONS = { onExcessProperty: "error" } as const;

export type MeiliIndexName = Schema.Schema.Type<typeof MeiliIndexNameSchema>;

export interface MembersIndexDocument {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  subtitle?: string;
  avatar?: string;
  orgId: string;
  createdAt: number;
  deactivated: boolean;
  name: string;
  email: string;
}

export interface CirclesIndexDocument {
  id: string;
  name: string;
  description: string | null;
  emoji: string;
  slug: string;
  image?: string;
  orgId: string;
}

export type IndexedAuthorKind = "member" | "app" | "imported" | "agent" | "external";

export interface PostsIndexDocument {
  id: string;
  orgId: string;
  teamId: string;
  author?: string;
  authorName: string;
  authorKind: IndexedAuthorKind;
  authorAvatarUrl?: string;
  authorWorkspaceName?: string;
  appStreamId?: string;
  appStreamName?: string;
  appConversation: boolean;
  promoted: boolean;
  circle: string;
  title: JsonValue;
  titleMarkdown: string;
  titleWithoutMarkdown: string;
  content: JsonValue;
  contentMarkdown: string;
  contentWithoutMarkdown: string;
  summary: string;
  summaryWithoutMarkdown: string;
  betterTitle: string;
  createdAt: number;
  decisionTitle?: string;
  decisionDocumentText?: string;
  decidedAt?: number;
}

export interface DecisionsIndexDocument {
  id: string;
  orgId: string;
  teamId: string;
  postId: string;
  author?: string;
  circle: string;
  post: string;
  title: string;
  summary: string;
  context: string;
  entityNames: ReadonlyArray<string>;
  decidedAt: number;
}

export type CommentKind = "chat" | "reply";

export interface CommentsIndexDocument {
  id: string;
  orgId: string;
  teamId: string;
  postId: string | null;
  conversationId: string | null;
  kind: CommentKind;
  streamKey: string | null;
  smallTalk: boolean;
  parentId?: string;
  author?: string;
  authorName?: string;
  authorKind: IndexedAuthorKind;
  authorAvatarUrl?: string;
  authorWorkspaceName?: string;
  appStreamId?: string;
  appStreamName?: string;
  circle: string;
  post?: string;
  createdAt: number;
  content: JsonValue;
  contentMarkdown: string;
  contentWithoutMarkdown: string;
  assetText?: string;
}

export interface MemoriesIndexDocument {
  id: string;
  orgId: string;
  scopeKey: string;
  scopeKind: "member" | "circle" | "workspace" | "repository" | "pair";
  memberId: string | null;
  teamId: string | null;
  repositoryId: string | null;
  kind: string;
  kindLabel: string;
  salience: string;
  status: "current" | "superseded" | "forgotten";
  text: string;
  entities: ReadonlyArray<string>;
  entityIds: ReadonlyArray<string>;
  validUntil: number;
  createdAt: number;
  lastUsedAt: number;
  useCount: number;
  updatedAt: number;
}

export interface EntitiesIndexDocument {
  id: string;
  orgId: string;
  scopeKey: string;
  scopeKind: "member" | "circle" | "workspace" | "repository" | "pair";
  name: string;
  normalizedName: string;
  type: string;
  memberId: string | null;
  aliases: ReadonlyArray<string>;
  neighbours: ReadonlyArray<string>;
  gloss: string;
  memoryCount: number;
  updatedAt: number;
}

export type AssetKind = FilePreviewKind | "video";

export const AssetSourceSchema = Schema.Literal("post", "reply", "agent_conversation");

export type AssetSource = Schema.Schema.Type<typeof AssetSourceSchema>;

export interface AssetsIndexDocument {
  id: string;
  orgId: string;
  kind: AssetKind;
  fileName: string;
  mimeType: string;
  fileSize: number;
  caption: string;
  ocrText: string;
  extractedText: string;
  embeddingText: string;
  summary?: string;
  summaryShort?: string;
  source: AssetSource;
  teamId?: string;
  postId?: string;
  commentId?: string;
  commentParentId?: string;
  conversationId?: string;
  ownerMemberId?: string;
  sharedWithMembers: ReadonlyArray<string>;
  sharedWithCircles: ReadonlyArray<string>;
  authorMemberId: string;
  createdAt: number;
  durationMs?: number;
  thumbnailUrl?: string;
}

export const AssetPartKindSchema = Schema.Literal("page", "sheet", "slide", "section", "segment");

export const AssetPartsIndexDocumentSchema = Schema.Struct({
  id: Schema.String,
  fileUploadId: Schema.String,
  orgId: Schema.String,
  kind: AssetPartKindSchema,
  index: Schema.Int,
  number: Schema.Int,
  label: Schema.String,
  startMs: Schema.optional(Schema.Int),
  endMs: Schema.optional(Schema.Int),
  fileName: Schema.String,
  mimeType: Schema.String,
  text: Schema.String,
  source: AssetSourceSchema,
  teamId: Schema.optional(Schema.String),
  postId: Schema.optional(Schema.String),
  commentId: Schema.optional(Schema.String),
  commentParentId: Schema.optional(Schema.String),
  conversationId: Schema.optional(Schema.String),
  ownerMemberId: Schema.optional(Schema.String),
  sharedWithMembers: Schema.Array(Schema.String),
  sharedWithCircles: Schema.Array(Schema.String),
  authorMemberId: Schema.String,
  createdAt: Schema.Int,
});

export type AssetPartsIndexDocument = Schema.Schema.Type<typeof AssetPartsIndexDocumentSchema>;

export const CallSummaryDocumentKindSchema = Schema.Literal(
  "overview",
  "nextStep",
  ...CallSummaryItemKindSchema.literals,
);

export type CallSummaryDocumentKind = typeof CallSummaryDocumentKindSchema.Type;

const CALL_CHAT_DOCUMENT_ID_PATTERN = /^callchat_(.+?)(?:_p\d+)?$/u;

export const callChatMessageId = (documentId: string) =>
  Option.fromNullable(CALL_CHAT_DOCUMENT_ID_PATTERN.exec(documentId)?.[1]);

const CALL_MIRROR_DOCUMENT_ID_PATTERN = /^callmirror_(.+)$/u;

export const callMirrorDocumentId = (mirrorId: string) => `callmirror_${mirrorId}`;

export const callMirrorIdOfDocument = (documentId: string) =>
  Option.fromNullable(CALL_MIRROR_DOCUMENT_ID_PATTERN.exec(documentId)?.[1]);

export const CallsIndexDocumentKindSchema = Schema.Literal("call", "summary", "turn", "chat");

export type CallsIndexDocumentKind = typeof CallsIndexDocumentKindSchema.Type;

export interface CallsIndexDocument {
  id: string;
  orgId: string;
  circleIds: ReadonlyArray<string>;
  kind: CallsIndexDocumentKind;
  callId: string;
  postId: string;
  teamSlug: string;
  title: string;
  text: string;
  createdAt: number;
  speakerName: string | null;
  speakerProbable: boolean;
  speakerMemberId: string | null;
  summaryKind: CallSummaryDocumentKind | null;
  segmentSeq: number | null;
  startMs: number | null;
  messageId: string | null;
}

export interface AgentMessagesIndexDocument {
  id: string;
  orgId: string;
  conversationKind: "agent" | "post";
  conversationId: string;
  memberIds: ReadonlyArray<string>;
  circleIds: ReadonlyArray<string>;
  authorMemberId: string | null;
  role: "person" | "agent";
  text: string;
  createdAt: number;
  title: string;
  parentReplyId: string | null;
  assetText?: string;
}

export interface DirectMessagesIndexDocument {
  id: string;
  orgId: string;
  participantMemberIds: ReadonlyArray<string>;
  authorMemberId: string;
  recipientMemberId: string;
  authorName: string;
  text: string;
  createdAt: number;
  editedAt: number | null;
  assetText?: string;
}

export interface AgentConversationsIndexDocument {
  id: string;
  orgId: string;
  ownerMemberId: string;
  title: string;
  summary: string;
  memberIds: ReadonlyArray<string>;
  circleIds: ReadonlyArray<string>;
  messageIds: ReadonlyArray<string>;
  messageCount: number;
  agentKind: "reintersect" | "claudeCode" | "codex";
  purpose: "chat" | "execute";
  createdAt: number;
  updatedAt: number;
  assetText?: string;
}

export interface LinksIndexDocument {
  id: string;
  orgId: string;
  externalRef: string;
  connectorResourceId: string;
  webPageId: string;
  url: string;
  dedupeKey: string;
  host: string;
  title: string;
  description: string;
  excerpt: string;
  siteName: string;
  memberIds: ReadonlyArray<string>;
  circleIds: ReadonlyArray<string>;
  sharedByMemberIds: ReadonlyArray<string>;
  firstSharedAt: number;
  lastSharedAt: number;
  publishedAt?: number;
  embeddingText: string;
  thumbnailUrl?: string;
  faviconId?: string;
  faviconKey?: string;
}

export type ImportedMessageKind = "message" | "threadParent" | "threadReply" | "broadcast";

export type ImportedMessageProvider = "slack" | "discord";

export interface ImportedMessagesIndexDocument {
  id: string;
  orgId: string;
  teamId: string;
  importId: string;
  provider: ImportedMessageProvider;
  circle: string;
  sourceChannelName: string;
  authorName: string;
  authorKind: Extract<IndexedAuthorKind, "imported">;
  authorAvatarUrl?: string;
  kind: ImportedMessageKind;
  text: string;
  threadText?: string;
  replyCount: number;
  postId?: string;
  createdAt: number;
}

export const IMPORTED_MESSAGES_SEMANTIC_RATIO = 0.5;

export type AppObjectInstallKind = "workspace" | "dev";

export type AppObjectVisibility = "workspace" | "circles";

export interface AppObjectsIndexDocument {
  id: string;
  orgId: string;
  appId: string;
  installId: string;
  installKind: AppObjectInstallKind;
  devMemberId: string | null;
  kind: string;
  externalId: string;
  title: string;
  subtitle: string | null;
  body: string;
  url: string;
  visibility: AppObjectVisibility;
  circleIds: ReadonlyArray<string>;
  updatedAt: number;
}

export type ConnectorToolSource = "composio" | "mcp";

export interface ConnectorToolsIndexDocument {
  id: string;
  slug: string;
  source: ConnectorToolSource;
  toolkit: string;
  toolkitName: string;
  name: string;
  description: string;
  argumentNames: ReadonlyArray<string>;
  argumentText: string;
  tags: ReadonlyArray<string>;
  readOnly: boolean;
  destructive: boolean;
  deprecated: boolean;
  version: string;
  noAuth: boolean;
  organizationId: string | null;
  connectorId: string | null;
  requiresApproval: boolean;
  inputSchemaJson: string;
}

export interface MeiliStoryDocument {
  id: string;
  orgId: string;
  storyId: string;
  gate: string | null;
  workspace: boolean;
  readerMemberIds: ReadonlyArray<string>;
  emoji: string | null;
  title: string;
  phase: StoryPhase;
  whereStands: string | null;
  text: string;
  lastActivityAt: number;
}

export interface PostsSearchDocument
  extends Omit<PostsIndexDocument, "author" | "authorName" | "circle"> {
  author?: MembersIndexDocument | null;
  circle: CirclesIndexDocument;
}

export interface CommentsSearchDocument
  extends Omit<CommentsIndexDocument, "author" | "circle" | "post" | "postId" | "conversationId"> {
  postId: string;
  conversationId: string;
  author?: MembersIndexDocument | null;
  circle: CirclesIndexDocument;
  post: Omit<PostsIndexDocument, "authorName">;
}

export type MeiliIndexDocument =
  | MembersIndexDocument
  | CirclesIndexDocument
  | PostsIndexDocument
  | CommentsIndexDocument
  | DecisionsIndexDocument
  | MemoriesIndexDocument
  | EntitiesIndexDocument
  | AssetsIndexDocument
  | AssetPartsIndexDocument
  | AgentMessagesIndexDocument
  | AgentConversationsIndexDocument
  | LinksIndexDocument
  | ImportedMessagesIndexDocument
  | CallsIndexDocument
  | DirectMessagesIndexDocument
  | AppObjectsIndexDocument
  | ConnectorToolsIndexDocument
  | MeiliStoryDocument;

export type MeiliSearchDocument =
  | MembersIndexDocument
  | CirclesIndexDocument
  | PostsSearchDocument
  | CommentsSearchDocument
  | AgentConversationsIndexDocument;

export type MeiliIndexByName = {
  members: MembersIndexDocument;
  circles: CirclesIndexDocument;
  posts: PostsIndexDocument;
  comments: CommentsIndexDocument;
  decisions: DecisionsIndexDocument;
  memories: MemoriesIndexDocument;
  entities: EntitiesIndexDocument;
  assets: AssetsIndexDocument;
  assetParts: AssetPartsIndexDocument;
  agentMessages: AgentMessagesIndexDocument;
  agentConversations: AgentConversationsIndexDocument;
  links: LinksIndexDocument;
  importedMessages: ImportedMessagesIndexDocument;
  calls: CallsIndexDocument;
  directMessages: DirectMessagesIndexDocument;
  appObjects: AppObjectsIndexDocument;
  connectorTools: ConnectorToolsIndexDocument;
  stories: MeiliStoryDocument;
};

export const MEILISEARCH_INDEX_DEFINITIONS = Schema.decodeUnknownSync(
  MeilisearchIndexDefinitionsSchema,
  STRICT_PARSE_OPTIONS,
)(indexDefinitions);

type MeiliIndexDefinition = (typeof MEILISEARCH_INDEX_DEFINITIONS)[number];

type MeiliEmbedderNameByIndex = {
  readonly [Definition in MeiliIndexDefinition as Definition["name"]]: Definition["embedder"]["name"];
};

const [
  members,
  circles,
  posts,
  comments,
  decisions,
  entities,
  memories,
  assets,
  assetParts,
  agentMessages,
  agentConversations,
  links,
  importedMessages,
  calls,
  directMessages,
  appObjects,
  connectorTools,
  stories,
] = MEILISEARCH_INDEX_DEFINITIONS;

export const EMBEDDER_NAME_BY_INDEX = {
  members: members.embedder.name,
  circles: circles.embedder.name,
  posts: posts.embedder.name,
  comments: comments.embedder.name,
  decisions: decisions.embedder.name,
  entities: entities.embedder.name,
  memories: memories.embedder.name,
  assets: assets.embedder.name,
  assetParts: assetParts.embedder.name,
  agentMessages: agentMessages.embedder.name,
  agentConversations: agentConversations.embedder.name,
  links: links.embedder.name,
  importedMessages: importedMessages.embedder.name,
  calls: calls.embedder.name,
  directMessages: directMessages.embedder.name,
  appObjects: appObjects.embedder.name,
  connectorTools: connectorTools.embedder.name,
  stories: stories.embedder.name,
} satisfies MeiliEmbedderNameByIndex;
