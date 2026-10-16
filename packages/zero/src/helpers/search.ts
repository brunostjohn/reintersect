import { Schema } from "effect";

export const SEARCH_TERM_MAX_LENGTH = 100;

export const SEARCH_RESULT_LIMIT_MAX = 50;

export const SearchTermSchema = Schema.String.pipe(
  Schema.trimmed(),
  Schema.minLength(1),
  Schema.maxLength(SEARCH_TERM_MAX_LENGTH),
);

export const SearchLimitSchema = Schema.Int.pipe(Schema.between(1, SEARCH_RESULT_LIMIT_MAX));

export const SearchSurfaceSchema = Schema.Literal("palette", "mentions");

export const SearchResultTypeSchema = Schema.Literal(
  "post",
  "circle",
  "member",
  "decision",
  "file",
  "agent_conversation",
  "link",
  "app_object",
  "action",
);

export const ilikeContains = (value: string) => `%${value.replace(/[\\%_]/g, "\\$&")}%`;
