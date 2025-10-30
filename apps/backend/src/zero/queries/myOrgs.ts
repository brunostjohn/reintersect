import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const myOrgs = syncedQueryWithContext(
  "myOrgs",
  z.tuple([]),
  ({ userId, memberId }: SessionContext) => {
    return builder.organization
      .whereExists("members", (q) =>
        q
          .whereExists("user", (q) =>
            q
              .where("id", "=", userId)
              .where("firstName", "!=", "null")
              .where("lastName", "!=", "null")
          )
          .where("deactivated", "=", false)
      )
      .related("members", (q) =>
        q.where("deactivated", "=", false).where("id", "=", memberId).one()
      );
  }
);

export type MyOrgsResult = QueryResultType<typeof myOrgs>;
