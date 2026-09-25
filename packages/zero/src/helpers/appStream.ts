import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithMemberId } from "./types";
import { isTeamMemberByTeamId } from "./teamMember";

type BuilderSchema = LiveSchema;

export const mySubscription =
  (ctx: WithMemberId, teamId: string) =>
  <T extends Query<"appStreamSubscription", BuilderSchema>>(q: T) =>
    q.whereExists("teamMember", isTeamMemberByTeamId(ctx, teamId), { scalar: true }).one();
