import { syncedQueryWithContext } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext, SyncedQueryOutput } from "..";

export const currentOrg = syncedQueryWithContext(
  "currentOrg",
  z.tuple([]),
  ({ memberId }: SessionContext) => {
    return builder.organization
      .whereExists("members", (q) =>
        q
          .where("id", "=", memberId)
          .where("deactivated", "=", false)
          .whereExists("user", (q) =>
            q.where("firstName", "!=", "null").where("lastName", "!=", "null")
          )
      )
      .one();
  }
);

export type CurrentOrgResult = SyncedQueryOutput<typeof currentOrg>;
