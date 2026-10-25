import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import type { CircleChatScope } from "#helpers/circleChat";
import { pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  hasAccessToTeam,
  paginate,
  visibleComment,
  WithPagination,
  withActorIdentity,
} from "#helpers/index";
import { ilikeContains, SearchTermSchema } from "#helpers/search";

export const CIRCLE_LINKS_PAGE_SIZE = 60;

const CIRCLE_LINK_SHARES_MAX = 50;

const CIRCLE_LINKS_ORDER = ["createdAt", "id"] as const;

type LinkShares = Query<"referenceOccurrence", LiveSchema>;

const circleLinkShares = ({ ctx, teamId }: CircleChatScope) =>
  builder.referenceOccurrence
    .where("teamId", "=", teamId)
    .where("provider", "!=", "Reintersect")
    .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true });

const matchingLinkSearch = (search: string | undefined) => (q: LinkShares) => {
  if (search === undefined) return q;

  const pattern = ilikeContains(search);

  return q.whereExists("resource", (resource) =>
    resource.where(({ cmp, or }) =>
      or(cmp("title", "ILIKE", pattern), cmp("url", "ILIKE", pattern)),
    ),
  );
};

const withLinkShareRow =
  ({ ctx, teamId }: CircleChatScope) =>
  <T extends LinkShares>(q: T) =>
    q
      .related("resource", (resource) =>
        resource.related("occurrences", (occurrences) =>
          occurrences
            .where("teamId", "=", teamId)
            .orderBy("createdAt", "desc")
            .limit(CIRCLE_LINK_SHARES_MAX)
            .related("reply", (reply) =>
              visibleComment(ctx)(reply).related("author", withActorIdentity),
            )
            .related("post", (post) =>
              post.where("teamId", "=", teamId).related("author", withActorIdentity),
            ),
        ),
      )
      .related("reply", (reply) =>
        visibleComment(ctx)(reply)
          .related("author", withActorIdentity)
          .related("referenceContexts", (context) => context.where("status", "=", "ready")),
      )
      .related("post", (post) =>
        post
          .where("teamId", "=", teamId)
          .related("author", withActorIdentity)
          .related("referenceContexts", (context) =>
            context.where("commentId", "IS", null).where("status", "=", "ready"),
          ),
      );

export const circleChatLinkQueries = {
  links: defineQuery(
    Schema.Struct({
      teamId: Schema.String,
      search: Schema.optional(SearchTermSchema),
      inclusive: Schema.optional(Schema.Boolean),
    }).pipe(WithPagination()),
    ({ args: { teamId, search, dir, limit, start, inclusive }, ctx }) =>
      paginate(
        withLinkShareRow({ ctx, teamId })(
          pipe(
            circleLinkShares({ ctx, teamId }).where("latestInCircle", "=", true),
            matchingLinkSearch(search),
          ),
        ),
        { dir, limit, start, inclusive, orderBy: CIRCLE_LINKS_ORDER },
      ),
  ),
  link: defineQuery(
    Schema.Struct({ teamId: Schema.String, id: Schema.String }),
    ({ args: { teamId, id }, ctx }) =>
      withLinkShareRow({ ctx, teamId })(
        circleLinkShares({ ctx, teamId }).where("id", "=", id),
      ).one(),
  ),
};

export type CircleChatLinkRow = QueryResultType<typeof circleChatLinkQueries.links>[number];
