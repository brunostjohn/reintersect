import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, WithMemberId, WithOrgId } from "./types";
import { Option } from "effect";
import {
  isActiveTeamMemberBySession,
  isTeamMember,
  isTeamMemberByTeamId,
  isTeamMemberFull,
} from "./teamMember";

type BuilderSchema = LiveSchema;

export const hasAccess =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(q: Query<"team", BuilderSchema, TReturn, TPinned>) =>
    q.whereExists("teamMembers", isTeamMember(ctx));

export const hasNarrowedAccess =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(q: Query<"team", BuilderSchema, TReturn, TPinned>) =>
    q.whereExists("teamMembers", isTeamMember(ctx), { flip: false });

export const hasAccessToTeam =
  (ctx: WithMemberId, teamId: string) =>
  <TReturn, TPinned extends string = never>(q: Query<"team", BuilderSchema, TReturn, TPinned>) =>
    q
      .where("id", "=", teamId)
      .whereExists("teamMembers", isTeamMemberByTeamId(ctx, teamId), { scalar: true });

export const hasAccessFull =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(q: Query<"team", BuilderSchema, TReturn, TPinned>) =>
    q.whereExists("teamMembers", isTeamMemberFull(ctx));

export const bySlug =
  (ctx: WithOrgId, slug: string) =>
  <TReturn, TPinned extends string = never>(q: Query<"team", BuilderSchema, TReturn, TPinned>) =>
    q.where("slug", "=", slug).where("orgId", "=", ctx.orgId);

export const GENERAL_CIRCLE_SLUG = "general";

export const inMyGeneralCircle =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(q: Query<"team", BuilderSchema, TReturn, TPinned>) =>
    hasAccess(ctx)(bySlug(ctx, GENERAL_CIRCLE_SLUG)(q));

export const publicWorkspaceCircle = <TReturn>(q: Query<"team", BuilderSchema, TReturn>) =>
  q.where("visibility", "=", "public").where("external", "=", false).related("connectPeer");

export const isUnconnectedCircle = ({ connectPeer }: { readonly connectPeer?: unknown }) =>
  Option.isNone(Option.fromNullable(connectPeer));

export const withConnectionPeers = <TReturn>(q: Query<"team", BuilderSchema, TReturn>) =>
  q.related("connectPeer", (peer) =>
    peer.related("connection", (connection) => connection.related("peers").one()).one(),
  );

export const hasActiveTeamMemberBySession =
  ({ memberId, userId, orgId }: SessionCtx) =>
  <TReturn, TPinned extends string = never>(q: Query<"team", BuilderSchema, TReturn, TPinned>) =>
    q.whereExists("teamMembers", isActiveTeamMemberBySession({ memberId, userId, orgId }));
