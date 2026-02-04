import { Query } from "@rocicorp/zero";
import { Schema } from "..";

export const activeMemberHavingActiveUserId =
  <Q extends Query<"member", Schema>>({ userId, orgId }: { userId: string; orgId: string }) =>
  (q: Q) =>
    q
      .where("organizationId", "=", orgId)
      .where("userId", "=", userId)
      .where("deactivated", "=", false)
      .whereExists("user", (q) =>
        q.where("firstName", "!=", "null").where("lastName", "!=", "null"),
      );
