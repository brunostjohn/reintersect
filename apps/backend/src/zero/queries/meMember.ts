import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const meMember = syncedQueryWithContext(
  "meMember",
  z.tuple([]),
  ({ memberId }: SessionContext) => {
    return builder.member
      .where("id", "=", memberId)
      .where("deactivated", "=", false)
      .whereExists("user", (q) =>
        q.where("firstName", "!=", "null").where("lastName", "!=", "null")
      )
      .related("user")
      .one();
  }
);

export type MeMemberResult = QueryResultType<typeof meMember>;
