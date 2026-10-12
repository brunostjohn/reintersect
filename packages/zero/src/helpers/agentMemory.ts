import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx } from "./types";
import { Array } from "effect";
import { isMemberFull } from "./member";
import { hasAccess } from "./team";

type BuilderSchema = LiveSchema;

const normalisedText = ({ text }: { readonly text: string }) =>
  text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

export const uniqueMemoryTexts = <T extends { readonly text: string }>(rows: ReadonlyArray<T>) =>
  Array.dedupeWith(rows, (left, right) => normalisedText(left) === normalisedText(right));

export const currentMemory = <TReturn, TPinned extends string = never>(
  q: Query<"agentMemory", BuilderSchema, TReturn, TPinned>,
) =>
  q
    .where("supersededAt", "IS", null)
    .where("forgottenAt", "IS", null)
    .where("retiredAt", "IS", null);

export const activeWorkspace =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"organization", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.where("id", "=", ctx.orgId).whereExists("members", isMemberFull(ctx), { scalar: true });

export const readableMemory =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"agentMemory", BuilderSchema, TReturn, TPinned>,
  ) =>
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

export const readableScopeProfile =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"agentMemoryScopeProfile", BuilderSchema, TReturn, TPinned>,
  ) =>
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
