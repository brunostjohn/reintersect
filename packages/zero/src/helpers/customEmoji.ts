import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, WithOrgId } from "./types";
import { isAdminOrOwner, isMember } from "./member";
import { isTeamAdminOrOwner } from "./teamMember";

type BuilderSchema = LiveSchema;

export const manageableCustomEmoji =
  (ctx: SessionCtx) =>
  <T extends Query<"customEmoji", BuilderSchema>>(q: T) =>
    q
      .where("organizationId", "=", ctx.orgId)
      .where("deletedAt", "IS", null)
      .whereExists(
        "organization",
        (organization) =>
          organization
            .where("id", "=", ctx.orgId)
            .whereExists("members", isMember(ctx), { scalar: true }),
        { scalar: true },
      )
      .where(({ and, cmp, exists, or }) =>
        or(
          cmp("addedByMemberId", "=", ctx.memberId),
          and(
            cmp("teamId", "IS", null),
            exists("organization", (organization) =>
              organization.whereExists("members", isAdminOrOwner(ctx)),
            ),
          ),
          exists("team", (team) => team.whereExists("teamMembers", isTeamAdminOrOwner(ctx))),
        ),
      );

export const activeCustomEmojiByName =
  (ctx: WithOrgId, name: string) =>
  <T extends Query<"customEmoji", BuilderSchema>>(q: T) =>
    q.where("organizationId", "=", ctx.orgId).where("activeName", "=", name);

export const customEmojiAliasByName =
  (ctx: WithOrgId, name: string) =>
  <T extends Query<"customEmojiAlias", BuilderSchema>>(q: T) =>
    q.where("organizationId", "=", ctx.orgId).where("name", "=", name);
