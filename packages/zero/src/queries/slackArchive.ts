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

const SlackChannelIdsSchema = Schema.optional(Schema.Array(Schema.String));

interface CircleArchiveOptions {
  circleSlug: string;
  ctx: WithMemberId & WithOrgId;
}

const accessibleCircle =
  ({ circleSlug, ctx }: CircleArchiveOptions) =>
  <T extends Query<"team", LiveSchema>>(team: T) =>
    hasAccess(ctx)(bySlug(ctx, circleSlug)(team));

const circleArchiveMessages = (options: CircleArchiveOptions) =>
  builder.slackArchiveMessage.whereExists("team", accessibleCircle(options));

const inChannels =
  (slackChannelIds: ReadonlyArray<string> | undefined) =>
  <T extends Query<"slackArchiveMessage", LiveSchema>>(query: T) =>
    slackChannelIds && Array.isNonEmptyReadonlyArray(slackChannelIds)
      ? query.where("slackChannelId", "IN", [...slackChannelIds])
      : query;

const withMessageRelations = <T extends Query<"slackArchiveMessage", LiveSchema>>(query: T) =>
  query.related("author").related("files", (file) => file.orderBy("position", "asc"));

export const slackArchiveQueries = {
  circleChannels: defineQuery(
    Schema.Struct({ circleSlug: Schema.String }),
    ({ args: { circleSlug }, ctx }) =>
      builder.slackImportChannel
        .where("decision", "!=", "skip")
        .where("messagesImported", ">", 0)
        .whereExists("group", (group) =>
          group.whereExists("team", accessibleCircle({ circleSlug, ctx })),
        )
        .orderBy("name", "asc"),
  ),
  feed: defineQuery(
    Schema.Struct({ circleSlug: Schema.String, slackChannelIds: SlackChannelIdsSchema }).pipe(
      WithPagination({ optional: true }),
    ),
    ({ args: { circleSlug, slackChannelIds, dir, limit, start }, ctx }) =>
      paginateOptional(
        withMessageRelations(
          inChannels(slackChannelIds)(
            circleArchiveMessages({ circleSlug, ctx }).where("kind", "IN", [...TOP_LEVEL_KINDS]),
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
      slackChannelId: Schema.String,
      threadTs: Schema.String,
    }),
    ({ args: { circleSlug, slackChannelId, threadTs }, ctx }) =>
      withMessageRelations(
        circleArchiveMessages({ circleSlug, ctx })
          .where("slackChannelId", "=", slackChannelId)
          .where("threadTs", "=", threadTs)
          .where("kind", "IN", [...THREAD_REPLY_KINDS]),
      )
        .orderBy("createdAt", "asc")
        .limit(SLACK_THREAD_REPLY_LIMIT),
  ),
  firstAtOrAfter: defineQuery(
    Schema.Struct({
      circleSlug: Schema.String,
      createdAt: Schema.Number,
      slackChannelIds: SlackChannelIdsSchema,
    }),
    ({ args: { circleSlug, createdAt, slackChannelIds }, ctx }) =>
      inChannels(slackChannelIds)(
        circleArchiveMessages({ circleSlug, ctx })
          .where("kind", "IN", [...TOP_LEVEL_KINDS])
          .where("createdAt", ">=", createdAt),
      )
        .orderBy("createdAt", "asc")
        .one(),
  ),
  originForPost: defineQuery(
    Schema.Struct({ postId: Schema.String }),
    ({ args: { postId }, ctx }) =>
      builder.slackArchiveMessage
        .where("postId", "=", postId)
        .whereExists(
          "post",
          (post) => post.where("id", "=", postId).whereExists("team", hasAccess(ctx)),
          { scalar: true },
        )
        .one(),
  ),
};

export type SlackArchiveChannelsResult = QueryResultType<typeof slackArchiveQueries.circleChannels>;
export type SlackArchiveFeedResult = QueryResultType<typeof slackArchiveQueries.feed>;
export type SlackArchiveMessageResult = QueryResultType<typeof slackArchiveQueries.messageById>;
export type SlackArchiveThreadResult = QueryResultType<typeof slackArchiveQueries.thread>;
