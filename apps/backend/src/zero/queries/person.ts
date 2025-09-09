import { syncedQueryWithContext } from "@rocicorp/zero";
import { builder, SessionContext } from "..";
import { z } from "zod";

export const person = syncedQueryWithContext(
  "person",
  z.tuple([z.string()]),
  ({ orgId }: SessionContext, memberId) => {
    return builder.member
      .one()
      .where("organizationId", "=", orgId)
      .where("deactivated", "=", false)
      .where("id", "=", memberId)
      .related("user");
  }
);
