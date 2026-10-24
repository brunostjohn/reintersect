import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx } from "./types";
import { activeWorkspace } from "./agentMemory";
import { hasAccess } from "./team";

type BuilderSchema = LiveSchema;

export const readableNote =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"circleAgentNote", BuilderSchema, TReturn, TPinned>,
  ) =>
    q
      .where("organizationId", "=", ctx.orgId)
      .where(({ and, cmp, exists, or }) =>
        or(
          and(cmp("audience", "=", "circle"), exists("team", hasAccess(ctx))),
          and(
            cmp("audience", "=", "workspace"),
            exists("organization", activeWorkspace(ctx), { scalar: true }),
          ),
        ),
      );

export const readableRoutine =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"circleAgentRoutine", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.where("organizationId", "=", ctx.orgId).whereExists("team", hasAccess(ctx));

export const readableWatch =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"circleAgentWatch", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.where("organizationId", "=", ctx.orgId).whereExists("team", hasAccess(ctx));
