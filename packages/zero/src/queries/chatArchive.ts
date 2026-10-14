import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import { Array, Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  bySlug,
  hasAccess,
  paginateOptional,
  type WithMemberId,
  type WithOrgId,
  WithPagination,
} from "#helpers/index";

export const SLACK_THREAD_REPLY_LIMIT = 100;

const TOP_LEVEL_KINDS = ["message", "threadParent"] as const;
const THREAD_REPLY_KINDS = ["threadReply", "broadcast"] as const;

const ChatArchiveProviderSchema = Schema.Literal("slack", "discord");

type ChatArchiveProvider = typeof ChatArchiveProviderSchema.Type;

const SourceChannelIdsSchema = Schema.optional(Schema.Array(Schema.String));

interface CircleArchiveOptions {
  circleSlug: string;
  ctx: WithMemberId & WithOrgId;
}

interface ProviderArchiveOptions extends CircleArchiveOptions {
  provider: ChatArchiveProvider;
}

const accessibleCircle =
  ({ circleSlug, ctx }: CircleArchiveOptions) =>
  <TReturn, TPinned extends string = never>(team: Query<"team", LiveSchema, TReturn, TPinned>) =>
    hasAccess(ctx)(bySlug(ctx, circleSlug)(team));

const circleArchiveMessages = (options: CircleArchiveOptions) =>
  builder.chatArchiveMessage.whereExists("team", accessibleCircle(options));

const archiveOnly = <TReturn, TPinned extends string = never>(
  query: Query<"chatArchiveMessage", LiveSchema, TReturn, TPinned>,
) => query.where("materializedAt", "IS", null);

const providerArchiveMessages = ({ provider, ...options }: ProviderArchiveOptions) =>
  circleArchiveMessages(options).where("provider", "=", provider);

const inChannels =
  (sourceChannelIds: ReadonlyArray<string> | undefined) =>
  <TReturn, TPinned extends string = never>(
    query: Query<"chatArchiveMessage", LiveSchema, TReturn, TPinned>,
  ) =>
    sourceChannelIds && Array.isNonEmptyReadonlyArray(sourceChannelIds)
      ? query.where("sourceChannelId", "IN", [...sourceChannelIds])
      : query;

const withMessageRelations = <TReturn, TPinned extends string = never>(
  query: Query<"chatArchiveMessage", LiveSchema, TReturn, TPinned>,
) => query.related("author").related("files", (file) => file.orderBy("position", "asc"));

export const chatArchiveQueries = {
  circleChannels: defineQuery(
    Schema.Struct({ circleSlug: Schema.String, provider: ChatArchiveProviderSchema }),
    ({ args: { circleSlug, provider }, ctx }) =>
      builder.chatImportChannel
        .where("decision", "!=", "skip")
        .where("messagesImported", ">", 0)
        .whereExists("import", (chatImport) => chatImport.where("provider", "=", provider))
        .whereExists("group", (group) =>
          group.whereExists("team", accessibleCircle({ circleSlug, ctx })),
        )
        .where(({ and, cmp, exists, or }) =>
          or(
            exists("import", (chatImport) => chatImport.where("historyMode", "=", "archive")),
            and(
              or(cmp("proposedKind", "IS", null), cmp("proposedKind", "=", "chat")),
              exists("group", (group) =>
                group.whereExists("team", (team) => team.where("kind", "=", "posts")),
              ),
            ),
          ),
        )
        .orderBy("name", "asc"),
  ),
  feed: defineQuery(
    Schema.Struct({
      circleSlug: Schema.String,
      provider: ChatArchiveProviderSchema,
      sourceChannelIds: SourceChannelIdsSchema,
    }).pipe(WithPagination({ optional: true })),
    ({ args: { circleSlug, provider, sourceChannelIds, dir, limit, start }, ctx }) =>
      paginateOptional(
        withMessageRelations(
          inChannels(sourceChannelIds)(
            archiveOnly(providerArchiveMessages({ circleSlug, ctx, provider })).where(
              "kind",
              "IN",
              [...TOP_LEVEL_KINDS],
            ),
          ),
        ),
        { dir, limit, start },
      ),
  ),
  messageById: defineQuery(
    Schema.Struct({ circleSlug: Schema.String, id: Schema.String }),
    ({ args: { circleSlug, id }, ctx }) =>
      withMessageRelations(circleArchiveMessages({ circleSlug, ctx }).where("id", "=", id)).one(),
  ),
  thread: defineQuery(
    Schema.Struct({
      circleSlug: Schema.String,
      provider: ChatArchiveProviderSchema,
      sourceChannelId: Schema.String,
      sourceThreadId: Schema.String,
    }),
    ({ args: { circleSlug, provider, sourceChannelId, sourceThreadId }, ctx }) =>
      withMessageRelations(
        archiveOnly(providerArchiveMessages({ circleSlug, ctx, provider }))
          .where("sourceChannelId", "=", sourceChannelId)
          .where("sourceThreadId", "=", sourceThreadId)
          .where("kind", "IN", [...THREAD_REPLY_KINDS]),
      )
        .orderBy("createdAt", "asc")
        .limit(SLACK_THREAD_REPLY_LIMIT),
  ),
  firstAtOrAfter: defineQuery(
    Schema.Struct({
      circleSlug: Schema.String,
      provider: ChatArchiveProviderSchema,
      createdAt: Schema.Number,
      sourceChannelIds: SourceChannelIdsSchema,
    }),
    ({ args: { circleSlug, provider, createdAt, sourceChannelIds }, ctx }) =>
      inChannels(sourceChannelIds)(
        archiveOnly(providerArchiveMessages({ circleSlug, ctx, provider }))
          .where("kind", "IN", [...TOP_LEVEL_KINDS])
          .where("createdAt", ">=", createdAt),
      )
        .orderBy("createdAt", "asc")
        .one(),
  ),
  originForPost: defineQuery(
    Schema.Struct({ postId: Schema.String }),
    ({ args: { postId }, ctx }) =>
      builder.chatArchiveMessage
        .where("postId", "=", postId)
        .whereExists(
          "post",
          (post) => post.where("id", "=", postId).whereExists("team", hasAccess(ctx)),
          { scalar: true },
        )
        .one(),
  ),
};

export type ChatArchiveChannelsResult = QueryResultType<typeof chatArchiveQueries.circleChannels>;
export type ChatArchiveFeedResult = QueryResultType<typeof chatArchiveQueries.feed>;
export type ChatArchiveMessageResult = QueryResultType<typeof chatArchiveQueries.messageById>;
export type ChatArchiveThreadResult = QueryResultType<typeof chatArchiveQueries.thread>;
