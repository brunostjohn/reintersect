import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithUserId } from "./types";
import { Array } from "effect";
import { ilikeContains } from "./search";

type BuilderSchema = LiveSchema;

export const hasName = <TReturn, TPinned extends string = never>(
  q: Query<"user", BuilderSchema, TReturn, TPinned>,
) => q.where("firstName", "!=", "null").where("lastName", "!=", "null");

export const isUser =
  (ctx: WithUserId) =>
  <TReturn, TPinned extends string = never>(q: Query<"user", BuilderSchema, TReturn, TPinned>) =>
    hasName(q).where("id", "=", ctx.userId);

export const searchTerms = (search: string | undefined) =>
  Array.filter((search ?? "").trim().split(/\s+/), (term) => term.length > 0);

export const matchesPersonSearch =
  (search: string | undefined) =>
  <TReturn, TPinned extends string = never>(q: Query<"user", BuilderSchema, TReturn, TPinned>) =>
    Array.reduce(searchTerms(search), hasName(q), (query, term) =>
      query.where(({ cmp, or }) =>
        or(
          cmp("firstName", "ILIKE", ilikeContains(term)),
          cmp("lastName", "ILIKE", ilikeContains(term)),
          cmp("email", "ILIKE", ilikeContains(term)),
        ),
      ),
    );
