import { syncedQueryWithContext } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const thisCircle = syncedQueryWithContext(
  "thisCircle",
  z.tuple([z.string()]),
  ({ memberId, orgId }: SessionContext, circleSlug) => {
    return builder.team
      .where("slug", "=", circleSlug)
      .where("orgId", "=", orgId)
      .whereExists("members", (q) =>
        q
          .where("memberId", "=", memberId)
          .where("disabled", "=", false)
          .whereExists("member", (q) => q.where("deactivated", "=", false))
      )
      .related("members", (q) =>
        q
          .where("disabled", "=", false)
          .whereExists("member", (q) => q.where("deactivated", "=", false))
          .related("member", (q) => q.related("user").one())
          .where("memberId", "!=", memberId)
          .orderBy("createdAt", "desc")
      )
      .one();
  }
);

export type ThisCircleResult = NonNullable<
  Awaited<ReturnType<ReturnType<typeof thisCircle>["run"]>>
>;
