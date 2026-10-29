import type { Hit } from "meilisearch";
import type {
  AgentConversationSearchResult,
  CircleSearchResult,
  DecisionSearchResult,
  FileSearchResult,
  LinkSearchResult,
  MemberSearchResult,
  PaletteAppsByInstall,
  PostSearchResult,
  ReplySearchResult,
  SearchAuthor,
  SearchResult,
  SnippetToken,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { conversationHasByline } from "@reintersect/effect/clientUtils";
import { FilePreviewKind } from "@reintersect/effect/types";
import { Array, Match, Option, Schema } from "effect";
import { toAppObject } from "./appObjectHits";
import { mergeFileResults, toAssetPart } from "./assetPartHits";
import { toCallHit } from "./callHits";
import { conversationHitTitle } from "./conversationHit";
import { toDirectMessage } from "./directMessageHits";
import { toImportedMessage } from "./importedMessageHits";
import { matchTokens, pickMatchedField } from "./snippet";
import { toStory } from "./storiesHits";
import { resultKey } from "./types";

export interface CircleRef {
  slug: string;
  name: string;
}

export type CirclesById = ReadonlyMap<string, CircleRef>;

export interface HitsToResultsOptions {
  hits: readonly Hit[];
  circles?: CirclesById;
  memberId?: string;
  apps?: PaletteAppsByInstall;
}

type HitContext = Omit<HitsToResultsOptions, "hits">;

const NO_APPS: PaletteAppsByInstall = new Map();

const MeiliCircle = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  slug: Schema.String,
  emoji: Schema.optional(Schema.NullOr(Schema.String)),
  description: Schema.optional(Schema.NullOr(Schema.String)),
});

const MeiliMember = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  subtitle: Schema.optional(Schema.String),
  avatar: Schema.optional(Schema.String),
});

const MeiliAuthorFields = {
  author: Schema.optional(
    Schema.Struct({ name: Schema.String, avatar: Schema.optional(Schema.String) }),
  ),
  authorName: Schema.optional(Schema.String),
  authorKind: Schema.optionalWith(
    Schema.Literal("member", "app", "imported", "agent", "external"),
    { default: () => "member" as const },
  ),
  authorAvatarUrl: Schema.optional(Schema.String),
  authorWorkspaceName: Schema.optional(Schema.String),
};

type MeiliAuthorHit = Schema.Struct.Type<typeof MeiliAuthorFields>;

const MeiliPost = Schema.Struct({
  id: Schema.String,
  titleWithoutMarkdown: Schema.String,
  betterTitle: Schema.optional(Schema.String),
  decidedAt: Schema.optional(Schema.Number),
  ...MeiliAuthorFields,
  circle: MeiliCircle,
});

const MeiliComment = Schema.Struct({
  id: Schema.String,
  postId: Schema.optional(Schema.NullOr(Schema.String)),
  kind: Schema.optional(Schema.Literal("chat", "reply")),
  parentId: Schema.optional(Schema.String),
  contentWithoutMarkdown: Schema.String,
  ...MeiliAuthorFields,
  circle: MeiliCircle,
  post: Schema.optional(
    Schema.Struct({
      id: Schema.String,
      titleWithoutMarkdown: Schema.String,
      betterTitle: Schema.optional(Schema.String),
    }),
  ),
});

const MeiliDecision = Schema.Struct({
  id: Schema.String,
  postId: Schema.String,
  title: Schema.String,
  circle: MeiliCircle,
});

const MeiliAgentConversation = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  summary: Schema.optional(Schema.String),
  updatedAt: Schema.optional(Schema.Number),
});

const MeiliAssetPost = Schema.Union(
  Schema.String,
  Schema.Struct({ id: Schema.String, circle: Schema.optional(Schema.Unknown) }),
);

const MeiliAsset = Schema.Struct({
  id: Schema.String,
  kind: Schema.Union(FilePreviewKind, Schema.Literal("video")),
  fileName: Schema.String,
  mimeType: Schema.String,
  caption: Schema.optional(Schema.String),
  source: Schema.Literal("post", "reply", "agent_conversation"),
  teamId: Schema.optional(Schema.String),
  postId: Schema.optional(MeiliAssetPost),
  commentId: Schema.optional(Schema.String),
  commentParentId: Schema.optional(Schema.String),
  conversationId: Schema.optional(Schema.String),
  thumbnailUrl: Schema.optional(Schema.String),
  durationMs: Schema.optional(Schema.Number),
  _formatted: Schema.optional(Schema.Struct({ extractedText: Schema.optional(Schema.String) })),
});

const MeiliLink = Schema.Struct({
  id: Schema.String,
  connectorResourceId: Schema.String,
  webPageId: Schema.String,
  url: Schema.String,
  host: Schema.String,
  title: Schema.String,
  siteName: Schema.String,
  description: Schema.optional(Schema.String),
  excerpt: Schema.optional(Schema.String),
  thumbnailUrl: Schema.optional(Schema.String),
  faviconId: Schema.optional(Schema.String),
  faviconKey: Schema.optional(Schema.String),
  _formatted: Schema.optional(Schema.Struct({ excerpt: Schema.optional(Schema.String) })),
});

type MeiliCommentHit = typeof MeiliComment.Type;

type MeiliAssetHit = typeof MeiliAsset.Type;

type MeiliLinkHit = typeof MeiliLink.Type;

type MeiliPostHit = typeof MeiliPost.Type;

const POST_SNIPPET_FIELDS = [
  "decisionTitle",
  "decisionDocumentText",
  "contentWithoutMarkdown",
  "summaryWithoutMarkdown",
] as const;

const ASSET_SNIPPET_FIELDS = ["caption"] as const;
const REPLY_SNIPPET_FIELDS = ["contentWithoutMarkdown"] as const;
const REPLY_EXCERPT_MAX_CHARS = 140;
const LINK_SNIPPET_FIELDS = ["description"] as const;
const DECISION_SNIPPET_FIELDS = ["summary", "context"] as const;
const AGENT_CONVERSATION_SNIPPET_FIELDS = ["summary"] as const;
const EPOCH_SECONDS_TO_MS = 1000;

export const AGENT_CHAT_CONTEXT = m.palette_agent_chat_context();

export const UNTITLED_AGENT_CONVERSATION = m.palette_untitled_agent_chat();

const snippetOf = (hit: Hit, fields: readonly string[]) => {
  const matched = pickMatchedField(hit, fields);

  return matched ? matchTokens(matched.text, matched.matches) : undefined;
};

const meiliScoreOf = (hit: Hit) => hit._federation?.weightedRankingScore ?? hit._rankingScore;

const meiliFields = (hit: Hit, snippet: SnippetToken[] | undefined) => ({
  meiliScore: meiliScoreOf(hit),
  snippet: snippet?.length ? snippet : undefined,
});

const searchAuthorOf = (hit: MeiliAuthorHit) =>
  Option.fromNullable(hit.author?.name.trim() || hit.authorName?.trim() || undefined).pipe(
    Option.map((name) => {
      const avatarUrl = hit.author?.avatar ?? hit.authorAvatarUrl ?? null;

      return Match.value(hit.authorKind).pipe(
        Match.when(
          "external",
          (): SearchAuthor => ({
            kind: "external",
            name,
            avatarUrl,
            workspaceName: hit.authorWorkspaceName?.trim() || null,
            peerKind: null,
          }),
        ),
        Match.when("agent", (kind): SearchAuthor => ({ kind, name, avatarUrl: null })),
        Match.whenOr(
          "member",
          "app",
          "imported",
          (kind): SearchAuthor => ({ kind, name, avatarUrl }),
        ),
        Match.exhaustive,
      );
    }),
    Option.getOrNull,
  );

const postResult = (hit: Hit, post: MeiliPostHit): PostSearchResult => {
  const derived = !conversationHasByline(post.authorKind);

  return {
    key: resultKey("post", post.id),
    kind: "post",
    id: post.id,
    title: conversationHitTitle(post),
    context: post.circle.name,
    teamId: post.circle.id,
    circleSlug: post.circle.slug,
    circleEmoji: post.circle.emoji ?? null,
    circleName: post.circle.name,
    author: derived ? null : searchAuthorOf(post),
    derived,
    decidedAt: post.decidedAt,
    ...meiliFields(hit, snippetOf(hit, POST_SNIPPET_FIELDS)),
  };
};

const replyExcerpt = (content: string) => {
  const trimmed = content.replace(/\s+/gu, " ").trim();

  return trimmed.length > REPLY_EXCERPT_MAX_CHARS
    ? `${trimmed.slice(0, REPLY_EXCERPT_MAX_CHARS - 1)}…`
    : trimmed;
};

const isChatMessage = ({ kind, postId }: MeiliCommentHit) => kind === "chat" || !postId;

const toReply = (hit: Hit) =>
  Schema.decodeUnknownOption(MeiliComment)(hit).pipe(
    Option.filter((reply) => isChatMessage(reply) || reply.post !== undefined),
    Option.map(
      (reply): ReplySearchResult => ({
        key: resultKey("reply", reply.id),
        kind: "reply",
        id: reply.id,
        title: replyExcerpt(reply.contentWithoutMarkdown) || "Reply",
        context: reply.circle.name,
        teamId: reply.circle.id,
        postId: reply.postId ?? undefined,
        parentReplyId: reply.parentId,
        postTitle: Option.getOrUndefined(
          Option.map(Option.fromNullable(reply.post), conversationHitTitle),
        ),
        chat: isChatMessage(reply),
        circleSlug: reply.circle.slug,
        circleEmoji: reply.circle.emoji ?? null,
        circleName: reply.circle.name,
        author: searchAuthorOf(reply),
        ...meiliFields(hit, snippetOf(hit, REPLY_SNIPPET_FIELDS)),
      }),
    ),
  );

const toPost = (hit: Hit) =>
  Schema.decodeUnknownOption(MeiliPost)(hit).pipe(Option.map((post) => postResult(hit, post)));

const toDecision = (hit: Hit) =>
  Schema.decodeUnknownOption(MeiliDecision)(hit).pipe(
    Option.map(
      (decision): DecisionSearchResult => ({
        key: resultKey("decision", decision.postId),
        kind: "decision",
        id: decision.postId,
        title: decision.title,
        context: decision.circle.name,
        teamId: decision.circle.id,
        postId: decision.postId,
        decisionId: decision.id,
        circleSlug: decision.circle.slug,
        circleName: decision.circle.name,
        ...meiliFields(hit, snippetOf(hit, DECISION_SNIPPET_FIELDS)),
      }),
    ),
  );

const toMember = (hit: Hit) =>
  Schema.decodeUnknownOption(MeiliMember)(hit).pipe(
    Option.map(
      (member): MemberSearchResult => ({
        key: resultKey("member", member.id),
        kind: "member",
        id: member.id,
        title: member.name,
        context: member.subtitle ?? "",
        subtitle: member.subtitle ?? null,
        ...meiliFields(hit, undefined),
      }),
    ),
  );

const toCircle = (hit: Hit) =>
  Schema.decodeUnknownOption(MeiliCircle)(hit).pipe(
    Option.map(
      (circle): CircleSearchResult => ({
        key: resultKey("circle", circle.id),
        kind: "circle",
        id: circle.id,
        title: circle.name,
        context: circle.description ?? "",
        slug: circle.slug,
        emoji: circle.emoji ?? null,
        ...meiliFields(hit, undefined),
      }),
    ),
  );

const toAgentConversation = (hit: Hit) =>
  Schema.decodeUnknownOption(MeiliAgentConversation)(hit).pipe(
    Option.map(
      (conversation): AgentConversationSearchResult => ({
        key: resultKey("agentConversation", conversation.id),
        kind: "agentConversation",
        id: conversation.id,
        title: conversation.title || UNTITLED_AGENT_CONVERSATION,
        context: AGENT_CHAT_CONTEXT,
        lastMessageAt:
          conversation.updatedAt === undefined
            ? null
            : conversation.updatedAt * EPOCH_SECONDS_TO_MS,
        ...meiliFields(hit, snippetOf(hit, AGENT_CONVERSATION_SNIPPET_FIELDS)),
      }),
    ),
  );

const assetCircleOf = (asset: MeiliAssetHit, circles: CirclesById | undefined) =>
  (typeof asset.postId === "object"
    ? Schema.decodeUnknownOption(MeiliCircle)(asset.postId.circle)
    : Option.none<CircleRef>()
  ).pipe(
    Option.orElse(() => Option.fromNullable(asset.teamId ? circles?.get(asset.teamId) : undefined)),
    Option.getOrUndefined,
  );

const assetSnippetOf = (hit: Hit, asset: MeiliAssetHit) => {
  const caption = snippetOf(hit, ASSET_SNIPPET_FIELDS);

  if (caption?.length) return caption;

  const excerpt = asset._formatted?.extractedText?.trim();

  return excerpt && hit._matchesPosition?.extractedText
    ? [{ text: excerpt, highlighted: false }]
    : undefined;
};

const toAsset = (hit: Hit, circles: CirclesById | undefined) =>
  Schema.decodeUnknownOption(MeiliAsset)(hit).pipe(
    Option.map((asset): FileSearchResult => {
      const postId = typeof asset.postId === "object" ? asset.postId.id : asset.postId;
      const circle = assetCircleOf(asset, circles);
      const agentChat = asset.source === "agent_conversation";

      return {
        key: resultKey("file", asset.id),
        kind: "file",
        id: asset.id,
        title: asset.fileName,
        context: agentChat ? AGENT_CHAT_CONTEXT : (circle?.name ?? ""),
        mimeType: asset.mimeType,
        assetKind: asset.kind,
        caption: asset.caption || null,
        postId,
        commentId: asset.commentId,
        commentParentId: asset.commentParentId,
        conversationId: asset.conversationId,
        circleSlug: circle?.slug,
        circleName: circle?.name,
        thumbnailUrl: asset.thumbnailUrl,
        durationMs: asset.durationMs,
        ...meiliFields(hit, assetSnippetOf(hit, asset)),
      };
    }),
  );

const linkSnippetOf = (hit: Hit, link: MeiliLinkHit) => {
  const description = snippetOf(hit, LINK_SNIPPET_FIELDS);

  if (description?.length) return description;

  const excerpt = link._formatted?.excerpt?.trim();

  return excerpt && hit._matchesPosition?.excerpt
    ? [{ text: excerpt, highlighted: false }]
    : undefined;
};

const toLink = (hit: Hit) =>
  Schema.decodeUnknownOption(MeiliLink)(hit).pipe(
    Option.map(
      (link): LinkSearchResult => ({
        key: resultKey("link", link.connectorResourceId),
        kind: "link",
        id: link.connectorResourceId,
        title: link.title || link.host,
        context: link.siteName || link.host,
        url: link.url,
        host: link.host,
        siteName: link.siteName || link.host,
        excerpt: link.description?.trim() || link.excerpt?.trim() || undefined,
        webPageId: link.webPageId,
        connectorResourceId: link.connectorResourceId,
        thumbnailUrl: link.thumbnailUrl,
        ...(link.faviconId && link.faviconKey
          ? { favicon: { id: link.faviconId, key: link.faviconKey } }
          : {}),
        ...meiliFields(hit, linkSnippetOf(hit, link)),
      }),
    ),
  );

const resultOf = (hit: Hit, { circles, memberId, apps = NO_APPS }: HitContext) =>
  Match.value(hit._federation?.indexUid ?? "").pipe(
    Match.when("posts", () => toPost(hit)),
    Match.when("comments", () => toReply(hit)),
    Match.when("decisions", () => toDecision(hit)),
    Match.when("members", () => toMember(hit)),
    Match.when("circles", () => toCircle(hit)),
    Match.when("assets", () => toAsset(hit, circles)),
    Match.when("assetParts", () => toAssetPart(hit, circles)),
    Match.when("agentConversations", () => toAgentConversation(hit)),
    Match.when("calls", () => toCallHit(hit, circles)),
    Match.when("links", () => toLink(hit)),
    Match.when("importedMessages", () => toImportedMessage(hit)),
    Match.when("directMessages", () => toDirectMessage(hit, memberId)),
    Match.when("appObjects", () => toAppObject(hit, apps)),
    Match.when("stories", () => toStory(hit, circles)),
    Match.orElse(() => Option.none<SearchResult>()),
  );

export const hitsToResults = ({ hits, ...context }: HitsToResultsOptions) =>
  mergeFileResults(Array.filterMap(hits, (hit) => resultOf(hit, context)));
