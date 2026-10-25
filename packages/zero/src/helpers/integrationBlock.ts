import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, WithMemberId } from "./types";
import { visibleComment } from "./comment";
import { visibleDirectMessage } from "./directMessage";
import { isAdminOrOwner, isMemberFull } from "./member";
import { inAccessibleTeamBySession } from "./post";
import { hasActiveTeamMemberBySession } from "./team";
import { isTeamAdminOrOwner } from "./teamMember";

type BuilderSchema = LiveSchema;

const isMessageParticipant =
  (ctx: SessionCtx) =>
  <T extends Query<"memberChatMessage", BuilderSchema>>(q: T) =>
    visibleDirectMessage(ctx)(q).where(({ exists, or }) =>
      or(exists("fromMember", isMemberFull(ctx)), exists("toMember", isMemberFull(ctx))),
    );

export const accessibleIntegrationBlock =
  (ctx: SessionCtx) =>
  <T extends Query<"integrationBlock", BuilderSchema>>(q: T) =>
    q.where("organizationId", "=", ctx.orgId).where(({ exists, or }) =>
      or(
        exists("post", inAccessibleTeamBySession(ctx)),
        exists("comment", (comment) =>
          visibleComment(ctx)(comment).whereExists("team", hasActiveTeamMemberBySession(ctx)),
        ),
        exists("message", isMessageParticipant(ctx)),
        exists("invocation", (invocation) =>
          invocation.where("invokerMemberId", "=", ctx.memberId),
        ),
      ),
    );

export const accessibleIntegrationBlockMirror =
  (ctx: SessionCtx) =>
  <T extends Query<"integrationBlockMirror", BuilderSchema>>(q: T) =>
    q
      .where("organizationId", "=", ctx.orgId)
      .whereExists("team", hasActiveTeamMemberBySession(ctx));

interface JoinHint {
  readonly flip?: boolean;
}

const PLANNER_CHOOSES: JoinHint = {};

const PARENT_DRIVEN: JoinHint = { flip: false };

const administeredBlock =
  (ctx: WithMemberId, hint: JoinHint) =>
  <T extends Query<"integrationBlock", BuilderSchema>>(q: T) =>
    q.where(({ exists, or }) =>
      or(
        exists(
          "team",
          (team) => team.whereExists("teamMembers", isTeamAdminOrOwner(ctx), hint),
          hint,
        ),
        exists(
          "organization",
          (organization) => organization.whereExists("members", isAdminOrOwner(ctx), hint),
          hint,
        ),
      ),
    );

const audienceSlotsVisible =
  (ctx: WithMemberId, hint: JoinHint) =>
  <T extends Query<"integrationBlockAudienceSlot", BuilderSchema>>(q: T) =>
    q.where(({ and, cmp, exists, or }) =>
      or(
        and(cmp("kind", "=", "Creator"), cmp("creatorMemberId", "=", ctx.memberId)),
        and(
          cmp("kind", "=", "Members"),
          exists("members", (member) => member.where("memberId", "=", ctx.memberId), hint),
        ),
        and(cmp("kind", "=", "Admins"), exists("block", administeredBlock(ctx, hint), hint)),
      ),
    );

const talliesVisible =
  (ctx: WithMemberId, hint: JoinHint) =>
  <T extends Query<"integrationBlockTally", BuilderSchema>>(q: T) =>
    q.where(({ cmp, exists, or }) =>
      or(cmp("restricted", "=", false), exists("slot", audienceSlotsVisible(ctx, hint), hint)),
    );

export const administeredIntegrationBlock = (ctx: WithMemberId) =>
  administeredBlock(ctx, PLANNER_CHOOSES);

export const visibleAudienceSlots = (ctx: WithMemberId) =>
  audienceSlotsVisible(ctx, PLANNER_CHOOSES);

export const visibleTallies = (ctx: WithMemberId) => talliesVisible(ctx, PLANNER_CHOOSES);

export const withIntegrationBlockViewer =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"integrationBlock", BuilderSchema, TReturn, TPinned>,
  ) =>
    q
      .related("install")
      .related("app")
      .related("audienceSlots", (slot) =>
        audienceSlotsVisible(ctx, PARENT_DRIVEN)(slot).orderBy("slot", "asc"),
      )
      .related("viewerValues", (value) => value.where("memberId", "=", ctx.memberId))
      .related("tallies", (tally) =>
        talliesVisible(ctx, PARENT_DRIVEN)(tally).orderBy("input", "asc").orderBy("value", "asc"),
      );

export interface HostedBlocksScope {
  readonly ctx: SessionCtx;
  readonly teamId: string;
}

export const circleHostedBlocks =
  ({ ctx, teamId }: HostedBlocksScope) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"integrationBlock", BuilderSchema, TReturn, TPinned>,
  ) =>
    withIntegrationBlockViewer(ctx)(
      q
        .where("organizationId", "=", ctx.orgId)
        .where("teamId", "=", teamId)
        .where("removedAt", "IS", null),
    );

export const circleHostedBlockMirrors =
  ({ ctx, teamId }: HostedBlocksScope) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"integrationBlockMirror", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.where("organizationId", "=", ctx.orgId).where("teamId", "=", teamId);

export const directHostedBlocks =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"integrationBlock", BuilderSchema, TReturn, TPinned>,
  ) =>
    withIntegrationBlockViewer(ctx)(
      q.where("organizationId", "=", ctx.orgId).where("removedAt", "IS", null),
    );
