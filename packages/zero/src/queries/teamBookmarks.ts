import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { hasAccessToTeam } from "#helpers/index";

export const teamBookmarkQueries = {
  forCircle: defineQuery(Schema.Struct({ teamId: Schema.String }), ({ args: { teamId }, ctx }) =>
    builder.teamBookmark
      .where("teamId", "=", teamId)
      .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
      .orderBy("position", "asc")
      .orderBy("id", "asc"),
  ),
};

export type CircleBookmarksResult = QueryResultType<typeof teamBookmarkQueries.forCircle>;
export type CircleBookmarkRow = CircleBookmarksResult[number];
