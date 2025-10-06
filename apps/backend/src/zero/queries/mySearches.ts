import { syncedQueryWithContext } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext, SyncedQueryOutput } from "..";

export const mySearches = syncedQueryWithContext(
  "mySearches",
  z.tuple([
    z.object({
      limit: z.number().optional(),
    }),
  ]),
  ({ memberId }: SessionContext, { limit }) => {
    if (!limit)
      return builder.searchQuery.where("memberId", "=", memberId).orderBy("createdAt", "desc");
    return builder.searchQuery
      .where("memberId", "=", memberId)
      .orderBy("createdAt", "desc")
      .limit(limit);
  }
);

export type Search = SyncedQueryOutput<typeof mySearches>;
