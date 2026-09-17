import { Schema } from "effect";

export const MemoryEntityTypeSchema = Schema.Literal(
  "person",
  "organisation",
  "system",
  "repository",
  "project",
  "product",
  "place",
  "document",
  "other",
);

export type MemoryEntityType = typeof MemoryEntityTypeSchema.Type;

export const MAX_ENTITIES_PER_MEMORY = 6;

export const MAX_RELATIONS_PER_MEMORY = 3;

export const MAX_ALIASES_PER_ENTITY = 4;

export const MEMORY_ENTITY_NAME_MAX_CHARS = 120;

export const MEMORY_RELATION_NAME_MAX_CHARS = 40;

const MEMORY_RELATION_NAME_MAX_TOKENS = 3;

const COMBINING_MARKS = /\p{M}+/gu;
const SURROUNDING_QUOTES = /^[\s"'`‘’“”«»]+|[\s"'`‘’“”«»]+$/gu;
const TRAILING_POSSESSIVE = /['’]s$/u;
const UNSUPPORTED_ENTITY_CHARACTERS = /[^\p{L}\p{N}._\-/\s]+/gu;
const WHITESPACE_RUN = /\s+/gu;
const UNSUPPORTED_RELATION_CHARACTERS = /[^\p{L}\p{N}]+/gu;
const SURROUNDING_UNDERSCORES = /^_+|_+$/gu;

export const entityCharacterFold = (value: string) =>
  value
    .normalize("NFKD")
    .replace(COMBINING_MARKS, "")
    .toLowerCase()
    .replace(UNSUPPORTED_ENTITY_CHARACTERS, "")
    .replace(WHITESPACE_RUN, " ")
    .trim();

export const normalizeEntityName = (name: string) =>
  entityCharacterFold(
    name.toLowerCase().replace(SURROUNDING_QUOTES, "").replace(TRAILING_POSSESSIVE, ""),
  )
    .slice(0, MEMORY_ENTITY_NAME_MAX_CHARS)
    .trimEnd();

export const normalizeRelationName = (relation: string) => {
  const snake = relation
    .normalize("NFKD")
    .replace(COMBINING_MARKS, "")
    .toLowerCase()
    .replace(UNSUPPORTED_RELATION_CHARACTERS, "_")
    .replace(SURROUNDING_UNDERSCORES, "")
    .slice(0, MEMORY_RELATION_NAME_MAX_CHARS)
    .replace(SURROUNDING_UNDERSCORES, "");

  return snake.split("_").length > MEMORY_RELATION_NAME_MAX_TOKENS ? "" : snake;
};
