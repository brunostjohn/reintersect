import { syncedQueryWithContext } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext, SyncedQueryOutput } from "..";

export const myOrgs = syncedQueryWithContext(
  "myOrgs",
  z.tuple([]),
  ({ userId }: SessionContext) => {
    return builder.organization.whereExists("members", (q) =>
      q
        .whereExists("user", (q) =>
          q
            .where("id", "=", userId)
            .where("firstName", "!=", "null")
            .where("lastName", "!=", "null")
        )
        .where("deactivated", "=", false)
    );
  }
);

export type MyOrgsResult = SyncedQueryOutput<typeof myOrgs>;
