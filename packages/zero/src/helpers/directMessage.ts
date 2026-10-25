import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithMemberId } from "./types";

export const visibleDirectMessage =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberChatMessage", LiveSchema, TReturn, TPinned>,
  ) =>
    q.where(({ cmp, or }) =>
      or(cmp("uploadStaged", "=", false), cmp("fromMemberId", "=", ctx.memberId)),
    );

export const publishedDirectMessage = <TReturn, TPinned extends string = never>(
  q: Query<"memberChatMessage", LiveSchema, TReturn, TPinned>,
) => q.where("uploadStaged", "=", false);
