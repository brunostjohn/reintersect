import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithUserId } from "./types";

type BuilderSchema = LiveSchema;

export const hasName = <T extends Query<"user", BuilderSchema>>(q: T) =>
  q.where("firstName", "!=", "null").where("lastName", "!=", "null");

export const isUser =
  (ctx: WithUserId) =>
  <T extends Query<"user", BuilderSchema>>(q: T) =>
    hasName(q).where("id", "=", ctx.userId);
