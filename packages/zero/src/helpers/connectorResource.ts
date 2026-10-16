import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithMemberId } from "./types";

export const visibleConnectorResource =
  (ctx: WithMemberId) =>
  <TReturn>(q: Query<"connectorResource", LiveSchema, TReturn>) =>
    q.where(({ cmp, exists, or }) =>
      or(
        cmp("restricted", "=", false),
        exists("memberAccess", (access) =>
          access.where("memberId", "=", ctx.memberId).where("granted", "=", true),
        ),
      ),
    );
