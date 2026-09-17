import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx } from "./types";
import { isMemberFull } from "./member";
import { hasAccess } from "./team";

type BuilderSchema = LiveSchema;

const activeWorkspace =
  (ctx: SessionCtx) =>
  <T extends Query<"organization", BuilderSchema>>(q: T) =>
    q.where("id", "=", ctx.orgId).whereExists("members", isMemberFull(ctx), { scalar: true });

export const readableScopeProfile =
  (ctx: SessionCtx) =>
  <T extends Query<"agentMemoryScopeProfile", BuilderSchema>>(q: T) =>
    q
      .where("organizationId", "=", ctx.orgId)
      .where(({ and, cmp, exists, or }) =>
        or(
          and(
            cmp("scopeKind", "=", "member"),
            cmp("memberId", "=", ctx.memberId),
            exists("member", isMemberFull(ctx), { scalar: true }),
          ),
          and(cmp("scopeKind", "=", "circle"), exists("team", hasAccess(ctx))),
          and(
            cmp("scopeKind", "=", "workspace"),
            exists("organization", activeWorkspace(ctx), { scalar: true }),
          ),
        ),
      );
