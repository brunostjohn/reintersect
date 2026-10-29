import type {
  AgentConversationsIndexDocument,
  AppObjectsIndexDocument,
  AssetPartsIndexDocument,
  AssetsIndexDocument,
  CallsIndexDocument,
  DirectMessagesIndexDocument,
  ImportedMessagesIndexDocument,
  LinksIndexDocument,
  MeiliIndexName,
  MeiliStoryDocument,
} from "@reintersect/effect/types";
import type { SearchableMentionable } from "@reintersect/tiptap/isomorphic";
import type { MultiSearchQueryWithFederation } from "meilisearch";
import type { PaletteIndex, SearchCategory, SearchMode } from "./types";
import { EMBEDDER_NAME_BY_INDEX } from "@reintersect/effect/types";
import { Record } from "effect";
import { paletteIndexesFor } from "./categories";
import { STORY_HIGHLIGHT_POST_TAG, STORY_HIGHLIGHT_PRE_TAG } from "./storiesHits";

export type MeiliSearchMode = Exclude<SearchMode, "instant">;

export interface BuildPaletteQueriesOptions {
  query: string;
  category: SearchCategory;
  mode: MeiliSearchMode;
  localRuntime: boolean;
  memoryExtras: boolean;
  callsEnabled: boolean;
  directMessagesEnabled: boolean;
  appInstallIds?: ReadonlyArray<string>;
}

export interface BuildMentionQueriesOptions {
  query: string;
  types: readonly SearchableMentionable[];
}

type PaletteIndexOptions = Omit<MultiSearchQueryWithFederation, "indexUid" | "q">;

type HiddenAssetField = "ocrText" | "extractedText" | "embeddingText";

type HiddenAssetPartField =
  | "index"
  | "text"
  | "orgId"
  | "ownerMemberId"
  | "sharedWithMembers"
  | "sharedWithCircles"
  | "authorMemberId"
  | "createdAt";

type HiddenAgentConversationField =
  | "orgId"
  | "memberIds"
  | "circleIds"
  | "messageIds"
  | "postId"
  | "teamSlug"
  | "assetText";

type HiddenCallField = "orgId" | "circleIds" | "speakerMemberId" | "startMs";

type HiddenLinkField =
  | "orgId"
  | "externalRef"
  | "dedupeKey"
  | "memberIds"
  | "circleIds"
  | "sharedByMemberIds"
  | "firstSharedAt"
  | "lastSharedAt"
  | "publishedAt"
  | "embeddingText";

type HiddenImportedMessageField = "orgId" | "importId" | "threadText";

type HiddenDirectMessageField = "orgId" | "participantMemberIds" | "assetText";

type HiddenAppObjectField =
  | "orgId"
  | "installKind"
  | "devMemberId"
  | "visibility"
  | "circleIds"
  | "body";

type HiddenStoryField = "orgId" | "workspace" | "readerMemberIds" | "text";

export const KEYWORD_DEBOUNCE_MS = 80;
export const HYBRID_DEBOUNCE_MS = 350;
export const PALETTE_RANKING_SCORE_THRESHOLD = 0.1;
export const PALETTE_FEDERATION_LIMIT = 40;
export const MENTION_FEDERATION_LIMIT = 20;
export const MENTION_RANKING_SCORE_THRESHOLD = 0.2;

const ACTIVE_MEMBERS_FILTER = "deactivated = false";
const GENERAL_FEDERATION_WEIGHT: Record.ReadonlyRecord<PaletteIndex, number> = {
  decisions: 1.15,
  members: 1.1,
  posts: 1,
  comments: 0.95,
  directMessages: 0.9,
  circles: 0.85,
  importedMessages: 0.7,
  assets: 0.45,
  assetParts: 0.45,
  agentConversations: 0.42,
  calls: 0.4,
  links: 0.38,
  appObjects: 0.38,
  stories: 1,
};
const ONE_MOMENT_PER_CALL = { distinct: "callId" } as const;
const PERSON_MENTION_FEDERATION_WEIGHT = 2;
const HYBRID_SEMANTIC_RATIO = 0.5;
const SNIPPET_CROP_LENGTH = 40;
const STORY_SNIPPET_CROP_LENGTH = 24;
const ALL_MENTION_TYPES: readonly SearchableMentionable[] = ["person", "circle", "post"];

const RETRIEVED_ASSET_FIELDS: Record.ReadonlyRecord<
  Exclude<keyof AssetsIndexDocument, HiddenAssetField>,
  true
> = {
  id: true,
  orgId: true,
  kind: true,
  fileName: true,
  mimeType: true,
  fileSize: true,
  caption: true,
  summary: true,
  summaryShort: true,
  source: true,
  teamId: true,
  postId: true,
  commentId: true,
  commentParentId: true,
  conversationId: true,
  ownerMemberId: true,
  sharedWithMembers: true,
  sharedWithCircles: true,
  authorMemberId: true,
  createdAt: true,
  durationMs: true,
  thumbnailUrl: true,
};

const RETRIEVED_ASSET_PART_FIELDS: Record.ReadonlyRecord<
  Exclude<keyof AssetPartsIndexDocument, HiddenAssetPartField>,
  true
> = {
  id: true,
  fileUploadId: true,
  kind: true,
  number: true,
  label: true,
  startMs: true,
  endMs: true,
  fileName: true,
  mimeType: true,
  source: true,
  teamId: true,
  postId: true,
  commentId: true,
  commentParentId: true,
  conversationId: true,
};

const RETRIEVED_AGENT_CONVERSATION_FIELDS: Record.ReadonlyRecord<
  Exclude<keyof AgentConversationsIndexDocument, HiddenAgentConversationField>,
  true
> = {
  id: true,
  title: true,
  summary: true,
  agentKind: true,
  purpose: true,
  messageCount: true,
  updatedAt: true,
  createdAt: true,
  ownerMemberId: true,
};

const RETRIEVED_CALL_FIELDS: Record.ReadonlyRecord<
  Exclude<keyof CallsIndexDocument, HiddenCallField>,
  true
> = {
  id: true,
  kind: true,
  callId: true,
  postId: true,
  teamSlug: true,
  title: true,
  text: true,
  createdAt: true,
  speakerName: true,
  speakerProbable: true,
  summaryKind: true,
  segmentSeq: true,
  messageId: true,
};

const RETRIEVED_LINK_FIELDS: Record.ReadonlyRecord<
  Exclude<keyof LinksIndexDocument, HiddenLinkField>,
  true
> = {
  id: true,
  connectorResourceId: true,
  webPageId: true,
  url: true,
  host: true,
  title: true,
  description: true,
  excerpt: true,
  siteName: true,
  thumbnailUrl: true,
  faviconId: true,
  faviconKey: true,
};

const RETRIEVED_IMPORTED_MESSAGE_FIELDS: Record.ReadonlyRecord<
  Exclude<keyof ImportedMessagesIndexDocument, HiddenImportedMessageField>,
  true
> = {
  id: true,
  teamId: true,
  provider: true,
  circle: true,
  sourceChannelName: true,
  authorName: true,
  authorKind: true,
  authorAvatarUrl: true,
  kind: true,
  text: true,
  replyCount: true,
  postId: true,
  createdAt: true,
};

const RETRIEVED_DIRECT_MESSAGE_FIELDS: Record.ReadonlyRecord<
  Exclude<keyof DirectMessagesIndexDocument, HiddenDirectMessageField>,
  true
> = {
  id: true,
  authorMemberId: true,
  recipientMemberId: true,
  authorName: true,
  text: true,
  createdAt: true,
  editedAt: true,
};

const RETRIEVED_APP_OBJECT_FIELDS: Record.ReadonlyRecord<
  Exclude<keyof AppObjectsIndexDocument, HiddenAppObjectField>,
  true
> = {
  id: true,
  appId: true,
  installId: true,
  kind: true,
  externalId: true,
  title: true,
  subtitle: true,
  url: true,
  updatedAt: true,
};

const RETRIEVED_STORY_FIELDS: Record.ReadonlyRecord<
  Exclude<keyof MeiliStoryDocument, HiddenStoryField>,
  true
> = {
  id: true,
  storyId: true,
  gate: true,
  emoji: true,
  title: true,
  phase: true,
  whereStands: true,
  lastActivityAt: true,
};

const PALETTE_INDEX_OPTIONS: Record.ReadonlyRecord<PaletteIndex, PaletteIndexOptions> = {
  posts: { showMatchesPosition: true },
  comments: {
    attributesToCrop: ["contentWithoutMarkdown"],
    cropLength: SNIPPET_CROP_LENGTH,
    showMatchesPosition: true,
  },
  members: {
    filter: ACTIVE_MEMBERS_FILTER,
  },
  circles: {},
  decisions: {
    attributesToCrop: ["summary", "context"],
    cropLength: SNIPPET_CROP_LENGTH,
    showMatchesPosition: true,
  },
  assets: {
    attributesToRetrieve: Record.keys(RETRIEVED_ASSET_FIELDS),
    attributesToCrop: ["caption", "extractedText"],
    cropLength: SNIPPET_CROP_LENGTH,
    showMatchesPosition: true,
  },
  assetParts: {
    distinct: "fileUploadId",
    attributesToRetrieve: Record.keys(RETRIEVED_ASSET_PART_FIELDS),
    attributesToCrop: ["text"],
    cropLength: SNIPPET_CROP_LENGTH,
    showMatchesPosition: true,
  },
  agentConversations: {
    attributesToSearchOn: ["title", "summary", "assetText"],
    attributesToRetrieve: Record.keys(RETRIEVED_AGENT_CONVERSATION_FIELDS),
    attributesToCrop: ["summary"],
    cropLength: SNIPPET_CROP_LENGTH,
    showMatchesPosition: true,
  },
  calls: {
    attributesToSearchOn: ["text"],
    attributesToRetrieve: Record.keys(RETRIEVED_CALL_FIELDS),
    showMatchesPosition: true,
  },
  links: {
    attributesToRetrieve: Record.keys(RETRIEVED_LINK_FIELDS),
    attributesToCrop: ["description", "excerpt"],
    cropLength: SNIPPET_CROP_LENGTH,
    showMatchesPosition: true,
  },
  importedMessages: {
    attributesToRetrieve: Record.keys(RETRIEVED_IMPORTED_MESSAGE_FIELDS),
    showMatchesPosition: true,
  },
  directMessages: {
    attributesToRetrieve: Record.keys(RETRIEVED_DIRECT_MESSAGE_FIELDS),
    showMatchesPosition: true,
  },
  appObjects: {
    attributesToRetrieve: Record.keys(RETRIEVED_APP_OBJECT_FIELDS),
    attributesToCrop: ["body"],
    cropLength: SNIPPET_CROP_LENGTH,
    showMatchesPosition: true,
  },
  stories: {
    attributesToSearchOn: ["title", "whereStands", "text"],
    attributesToRetrieve: Record.keys(RETRIEVED_STORY_FIELDS),
    attributesToCrop: ["text"],
    cropLength: STORY_SNIPPET_CROP_LENGTH,
    attributesToHighlight: ["text", "whereStands"],
    highlightPreTag: STORY_HIGHLIGHT_PRE_TAG,
    highlightPostTag: STORY_HIGHLIGHT_POST_TAG,
  },
};

const RECENT_SORT: Record.ReadonlyRecord<PaletteIndex, string> = {
  posts: "createdAt:desc",
  comments: "createdAt:desc",
  members: "createdAt:desc",
  circles: "name:asc",
  decisions: "decidedAt:desc",
  assets: "createdAt:desc",
  assetParts: "createdAt:desc",
  agentConversations: "updatedAt:desc",
  calls: "createdAt:desc",
  links: "lastSharedAt:desc",
  importedMessages: "createdAt:desc",
  directMessages: "createdAt:desc",
  appObjects: "updatedAt:desc",
  stories: "lastActivityAt:desc",
};

const appInstallFilter = (installIds: ReadonlyArray<string>) =>
  // i18n-ignore: Meilisearch filter expression, never rendered
  `installId IN ${JSON.stringify(installIds)}`;

const MENTION_INDEX_FOR_TYPE: Record.ReadonlyRecord<SearchableMentionable, MeiliIndexName> = {
  person: "members",
  circle: "circles",
  post: "posts",
  agentConversation: "agentConversations",
};

const MENTION_SEARCHABLE_ATTRIBUTES: Record.ReadonlyRecord<SearchableMentionable, string[]> = {
  person: ["name", "firstName", "lastName", "subtitle"],
  circle: ["name", "slug"],
  post: ["titleWithoutMarkdown", "authorName", "betterTitle", "summaryWithoutMarkdown"],
  agentConversation: ["title", "summary"],
};

export const buildPaletteQueries = ({
  query,
  category,
  mode,
  localRuntime,
  memoryExtras,
  callsEnabled,
  directMessagesEnabled,
  appInstallIds = [],
}: BuildPaletteQueriesOptions) =>
  paletteIndexesFor(category, {
    memoryExtras,
    callsEnabled,
    directMessagesEnabled,
    appObjects: appInstallIds.length > 0,
  })
    .filter((index) => query.trim().length > 0 || index !== "assetParts")
    .map(
      (index): MultiSearchQueryWithFederation => ({
        indexUid: index,
        q: query,
        showRankingScore: true,
        rankingScoreThreshold: PALETTE_RANKING_SCORE_THRESHOLD,
        ...PALETTE_INDEX_OPTIONS[index],
        ...(category === "everything" && {
          federationOptions: { weight: GENERAL_FEDERATION_WEIGHT[index] },
        }),
        ...(query.trim().length === 0 && { sort: [RECENT_SORT[index]] }),
        ...(index === "calls" &&
          (category === "everything" || query.trim().length === 0) &&
          ONE_MOMENT_PER_CALL),
        ...(index === "appObjects" && { filter: appInstallFilter(appInstallIds) }),
        ...(!localRuntime &&
          query.trim().length > 0 && {
            hybrid: {
              embedder: EMBEDDER_NAME_BY_INDEX[index],
              semanticRatio: mode === "keyword" ? 0 : HYBRID_SEMANTIC_RATIO,
            },
          }),
      }),
    );

export const buildMentionQueries = ({ query, types }: BuildMentionQueriesOptions) =>
  (types.length > 0 ? types : ALL_MENTION_TYPES).map(
    (type): MultiSearchQueryWithFederation => ({
      indexUid: MENTION_INDEX_FOR_TYPE[type],
      q: query,
      attributesToSearchOn: MENTION_SEARCHABLE_ATTRIBUTES[type],
      rankingScoreThreshold: MENTION_RANKING_SCORE_THRESHOLD,
      ...(type === "person" && {
        federationOptions: { weight: PERSON_MENTION_FEDERATION_WEIGHT },
        filter: ACTIVE_MEMBERS_FILTER,
      }),
    }),
  );
