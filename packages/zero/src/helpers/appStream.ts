import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithMemberId } from "./types";
import { isTeamMemberByTeamId } from "./teamMember";

type BuilderSchema = LiveSchema;

export const mySubscription =
  (ctx: WithMemberId, teamId: string) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"appStreamSubscription", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.whereExists("teamMember", isTeamMemberByTeamId(ctx, teamId), { scalar: true }).one();

interface AppActivitySource {
  readonly lastAppActivityAt: number | null;
  readonly counts: { readonly lastAppEventAt: number | null } | null | undefined;
}

export const appActivityAt = ({ counts, lastAppActivityAt }: AppActivitySource) =>
  counts?.lastAppEventAt ?? lastAppActivityAt;

export const appActivityAfter =
  (after: number) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMessageBoardPost", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.where(({ cmp, exists, or }) =>
      or(
        exists("counts", (counts) => counts.where("lastAppEventAt", ">", after), { flip: false }),
        cmp("lastAppActivityAt", ">", after),
      ),
    );
