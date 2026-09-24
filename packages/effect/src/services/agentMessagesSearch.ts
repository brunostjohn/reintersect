import type { MultiSearchQuery, RecordAny } from "meilisearch";
import type { AgentMessagesIndexDocument } from "#types/index";
import { Effect, Array as EffectArray, Option, pipe, Schema } from "effect";
import {
  getAgentConversationPermalink,
  getConversationPermalink,
  getReplyPermalink,
} from "#schema/index";
import { EMBEDDER_NAME_BY_INDEX } from "#types/index";
import { appUrl } from "#utils/index";
import { MeilisearchService } from "./meilisearch";

export type AgentMessageConversationKind = AgentMessagesIndexDocument["conversationKind"];

export type AgentMessageRole = AgentMessagesIndexDocument["role"];

export const AGENT_MESSAGE_DOCUMENT_ID_PREFIX = {
  agent: "agent_",
  post: "post_",
  reply: "reply_",
} as const;

const AGENT_MESSAGES_INDEX_UID = "agentMessages";
const AGENT_MESSAGES_EMBEDDER = EMBEDDER_NAME_BY_INDEX.agentMessages;
const AGENT_MESSAGES_SEMANTIC_RATIO = 0.5;
const AGENT_MESSAGES_CROP_LENGTH = 40;
const AGENT_MESSAGES_OVER_FETCH = 3;

export interface AgentMessagesAccess {
  readonly circleIds: ReadonlyArray<string>;
  readonly memberId: string;
  readonly orgId: string;
}

export const agentMessagesAccessFilter = ({ circleIds, memberId, orgId }: AgentMessagesAccess) => {
  const organization = `orgId = ${JSON.stringify(orgId)}`;
  const member = `memberIds = ${JSON.stringify(memberId)}`;

  return circleIds.length === 0
    ? `${organization} AND ${member}`
    : `${organization} AND (${member} OR circleIds IN ${JSON.stringify(circleIds)})`;
};

export interface SearchAgentMessagesOptions {
  readonly access: AgentMessagesAccess;
  readonly circleId?: string;
  readonly fromEpoch?: number;
  readonly keywordOnly: boolean;
  readonly kind?: AgentMessageConversationKind;
  readonly limit: number;
  readonly query: string;
  readonly toEpoch?: number;
}

export interface AgentMessageHit {
  readonly authorMemberId: string | null;
  readonly conversationId: string;
  readonly date: number;
  readonly kind: AgentMessageConversationKind;
  readonly messageId: string;
  readonly parentReplyId: string | null;
  readonly role: AgentMessageRole;
  readonly score: number;
  readonly snippet: string;
  readonly title: string;
}

const AgentMessageSearchHit = Schema.Struct({
  id: Schema.String,
  conversationId: Schema.String,
  conversationKind: Schema.Literal("agent", "post"),
  authorMemberId: Schema.NullOr(Schema.String),
  role: Schema.Literal("person", "agent"),
  text: Schema.String,
  title: Schema.String,
  createdAt: Schema.Number,
  parentReplyId: Schema.NullOr(Schema.String),
  _formatted: Schema.optional(Schema.Struct({ text: Schema.optional(Schema.String) })),
  _rankingScore: Schema.optional(Schema.Number),
});

const searchFilter = ({ access, circleId, fromEpoch, kind, toEpoch }: SearchAgentMessagesOptions) =>
  [
    agentMessagesAccessFilter(access),
    ...(kind === undefined ? [] : [`conversationKind = ${JSON.stringify(kind)}`]),
    ...(circleId === undefined ? [] : [`circleIds = ${JSON.stringify(circleId)}`]),
    ...(fromEpoch === undefined ? [] : [`createdAt >= ${fromEpoch}`]),
    ...(toEpoch === undefined ? [] : [`createdAt <= ${toEpoch}`]),
  ].join(" AND ");

const searchQuery = (options: SearchAgentMessagesOptions): MultiSearchQuery => ({
  indexUid: AGENT_MESSAGES_INDEX_UID,
  q: options.query,
  filter: searchFilter(options),
  limit: options.limit * AGENT_MESSAGES_OVER_FETCH,
  attributesToCrop: ["text"],
  cropLength: AGENT_MESSAGES_CROP_LENGTH,
  showRankingScore: true,
  ...(options.keywordOnly
    ? {}
    : {
        hybrid: {
          embedder: AGENT_MESSAGES_EMBEDDER,
          semanticRatio: AGENT_MESSAGES_SEMANTIC_RATIO,
        },
      }),
});

const agentMessageHit = (hit: typeof AgentMessageSearchHit.Type): AgentMessageHit => ({
  authorMemberId: hit.authorMemberId,
  conversationId: hit.conversationId,
  date: hit.createdAt,
  kind: hit.conversationKind,
  messageId: hit.id,
  parentReplyId: hit.parentReplyId,
  role: hit.role,
  score: hit._rankingScore ?? 0,
  snippet: hit._formatted?.text ?? hit.text,
  title: hit.title,
});

export const searchAgentMessages = Effect.fn("agentMessages.search")(function* (
  options: SearchAgentMessagesOptions,
) {
  const meilisearch = yield* MeilisearchService;

  const response = yield* meilisearch.multiSearch<RecordAny>({ queries: [searchQuery(options)] });
  const hits = yield* Schema.decodeUnknown(Schema.Array(AgentMessageSearchHit))(
    pipe(
      EffectArray.head(response.results),
      Option.map((result) => result.hits),
      Option.getOrElse(() => EffectArray.empty<RecordAny>()),
    ),
  );
  const conversations = pipe(
    hits,
    EffectArray.map(agentMessageHit),
    EffectArray.dedupeWith((left, right) => left.conversationId === right.conversationId),
    EffectArray.take(options.limit),
  );

  yield* Effect.annotateCurrentSpan({
    "agentMessages.hits": hits.length,
    "agentMessages.conversations": conversations.length,
  });

  return conversations;
});

export interface AgentMessagePermalinkOptions {
  readonly conversationId: string;
  readonly kind: AgentMessageConversationKind;
  readonly messageId: string;
  readonly parentReplyId: string | null;
  readonly teamSlug: string | null;
}

export const agentMessagePermalink = ({
  conversationId,
  kind,
  messageId,
  parentReplyId,
  teamSlug,
}: AgentMessagePermalinkOptions) => {
  if (kind === "agent")
    return Option.some(getAgentConversationPermalink({ origin: appUrl, conversationId }));

  if (teamSlug === null) return Option.none<string>();

  const replyPrefix = AGENT_MESSAGE_DOCUMENT_ID_PREFIX.reply;

  if (!messageId.startsWith(replyPrefix))
    return Option.some(
      getConversationPermalink({ origin: appUrl, postId: conversationId, teamSlug }),
    );

  return Option.some(
    getReplyPermalink({
      origin: appUrl,
      parentReplyId,
      postId: conversationId,
      replyId: messageId.slice(replyPrefix.length),
      teamSlug,
    }),
  );
};
