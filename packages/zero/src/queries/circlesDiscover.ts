import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import type { SessionCtx } from "#helpers/index";
import { Array, Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  isActive,
  isTeamMember,
  PaginationDir,
  paginate,
  SEARCH_TERM_MAX_LENGTH,
  withReadState,
} from "#helpers/index";
import { ilikeContains } from "#helpers/search";

export const CIRCLE_DISCOVER_EXCLUDE_MAX = 50;
export const CIRCLE_DISCOVER_PARTICIPANTS_LIMIT = 12;

const DiscoverFilterArgs = Schema.Struct({
  search: Schema.optional(Schema.String.pipe(Schema.maxLength(SEARCH_TERM_MAX_LENGTH))),
  since: Schema.Int,
  excludeTeamIds: Schema.optional(
    Schema.Array(Schema.String).pipe(Schema.maxItems(CIRCLE_DISCOVER_EXCLUDE_MAX)),
  ),
});

const DiscoverPageArgs = Schema.extend(
  DiscoverFilterArgs,
  Schema.Struct({
    limit: Schema.Number,
    dir: PaginationDir,
    start: Schema.NullOr(
      Schema.Struct({
        id: Schema.String,
        latestActivityId: Schema.optional(Schema.NullOr(Schema.String)),
        createdAt: Schema.Number,
      }),
    ),
  }),
);

const DiscoverRowArgs = Schema.extend(DiscoverFilterArgs, Schema.Struct({ teamId: Schema.String }));

type DiscoverFilter = typeof DiscoverFilterArgs.Type;

const DISCOVER_ORDER = ["latestActivityId", "createdAt", "id"] as const;

const discoverFilter =
  (ctx: SessionCtx, search: string | undefined) =>
  <TReturn, TPinned extends string = never>(team: Query<"team", LiveSchema, TReturn, TPinned>) =>
    Array.reduce(
      Array.filter((search ?? "").trim().split(/\s+/), (term) => term.length > 0),
      team
        .where("orgId", "=", ctx.orgId)
        .where("visibility", "=", "public")
        .where("external", "=", false)
        .whereExists("teamMembers", (membership) =>
          isTeamMember(ctx)(membership).where("joinedAt", "IS", null),
        ),
      (query, term) => query.where("name", "ILIKE", ilikeContains(term)),
    );

const discoverPayload =
  (ctx: SessionCtx, since: number) =>
  <TReturn, TPinned extends string = never>(team: Query<"team", LiveSchema, TReturn, TPinned>) =>
    team
      .related("teamMembers", (membership) => withReadState(isTeamMember(ctx)(membership)).one())
      .related("messageBoardActivity", (activity) =>
        activity.where("actorId", "!=", ctx.memberId).orderBy("id", "desc").one(),
      )
      .related("conversationMembers", (participant) =>
        participant
          .where("memberId", "!=", ctx.memberId)
          .where("lastMessageAt", ">=", since)
          .whereExists("member", isActive)
          .related("member", (member) => member.related("user"))
          .orderBy("lastMessageAt", "desc")
          .limit(CIRCLE_DISCOVER_PARTICIPANTS_LIMIT),
      );

const discoverableHeads = (
  ctx: SessionCtx,
  { search, since, excludeTeamIds = [] }: DiscoverFilter,
) => {
  const heads = builder.teamHead
    .whereExists("team", discoverFilter(ctx, search), { flip: true })
    .related("team", discoverPayload(ctx, since));

  return Array.isNonEmptyReadonlyArray(excludeTeamIds)
    ? heads.where("id", "NOT IN", [...excludeTeamIds])
    : heads;
};

export const circleDiscoverQueries = {
  discoverPage: defineQuery(DiscoverPageArgs, ({ args: { limit, dir, start, ...filter }, ctx }) =>
    paginate(discoverableHeads(ctx, filter), { limit, dir, start, orderBy: DISCOVER_ORDER }),
  ),
  discoverRow: defineQuery(DiscoverRowArgs, ({ args: { teamId, ...filter }, ctx }) =>
    discoverableHeads(ctx, filter).where("id", "=", teamId).one(),
  ),
};

export type CircleDiscoverRow = QueryResultType<typeof circleDiscoverQueries.discoverPage>[number];
