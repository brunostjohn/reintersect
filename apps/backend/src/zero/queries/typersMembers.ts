import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const typersMembers = syncedQueryWithContext(
  "typersMembers",
  z.tuple([z.array(z.string())]),
  ({ memberId, orgId }: SessionContext, typers) => {
    return builder.member
      .whereExists("organization", (q) =>
        q.where("id", "=", orgId).whereExists("members", (q) =>
          q
            .where("id", "=", memberId)
            .where("deactivated", "=", false)
            .whereExists("user", (q) =>
              q.where("firstName", "!=", "null").where("lastName", "!=", "null")
            )
        )
      )
      .where("id", "IN", typers)
      .related("user");
  }
);

export type TypersMembersResult = QueryResultType<typeof typersMembers>;
