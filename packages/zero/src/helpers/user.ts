import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithUserId } from "./types";

type BuilderSchema = LiveSchema;

export const hasName = <TReturn, TPinned extends string = never>(
  q: Query<"user", BuilderSchema, TReturn, TPinned>,
) => q.where("firstName", "!=", "null").where("lastName", "!=", "null");

export const isUser =
  (ctx: WithUserId) =>
  <TReturn, TPinned extends string = never>(q: Query<"user", BuilderSchema, TReturn, TPinned>) =>
    hasName(q).where("id", "=", ctx.userId);
