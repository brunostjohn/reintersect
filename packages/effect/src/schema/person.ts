import { Array, Option, pipe, Schema, String } from "effect";

export const PERSON_NAME_MAX_LENGTH = 120;

export const PERSON_EMAIL_MAX_LENGTH = 320;

export const PERSON_DOMAIN_MAX_LENGTH = 253;

export const PERSON_MERGE_HOPS_MAX = 8;

const PERSON_NORMALIZED_NAME_MAX_CHARS = 120;

const COMBINING_MARKS = /\p{M}+/gu;
const SURROUNDING_QUOTES = /^[\s"'`‘’“”«»]+|[\s"'`‘’“”«»]+$/gu;
const TRAILING_POSSESSIVE = /['’]s$/u;
const UNSUPPORTED_NAME_CHARACTERS = /[^\p{L}\p{N}._\-/\s]+/gu;
const WHITESPACE_RUN = /\s+/gu;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const DOMAIN_SHAPE = /^[^\s@/:]+\.[^\s@/:]+$/u;

export const normalizePersonName = (name: string) =>
  name
    .toLowerCase()
    .replace(SURROUNDING_QUOTES, "")
    .replace(TRAILING_POSSESSIVE, "")
    .normalize("NFKD")
    .replace(COMBINING_MARKS, "")
    .toLowerCase()
    .replace(UNSUPPORTED_NAME_CHARACTERS, "")
    .replace(WHITESPACE_RUN, " ")
    .trim()
    .slice(0, PERSON_NORMALIZED_NAME_MAX_CHARS)
    .trimEnd();

export const emailDomainOf = (email: string) =>
  pipe(email, String.split("@"), Array.last, Option.filter(String.isNonEmpty));

const LowercaseTrimmed = Schema.Trim.pipe(Schema.compose(Schema.Lowercase));

export const PersonNameSchema = Schema.Trim.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(PERSON_NAME_MAX_LENGTH),
);

export const PersonEmailSchema = LowercaseTrimmed.pipe(
  Schema.maxLength(PERSON_EMAIL_MAX_LENGTH),
  Schema.pattern(EMAIL_SHAPE),
);

export const PersonDomainSchema = LowercaseTrimmed.pipe(
  Schema.maxLength(PERSON_DOMAIN_MAX_LENGTH),
  Schema.pattern(DOMAIN_SHAPE),
);

export const NewPersonSchema = Schema.Struct({
  name: PersonNameSchema,
  email: Schema.optional(PersonEmailSchema),
  domain: Schema.optional(PersonDomainSchema),
});
export type NewPerson = typeof NewPersonSchema.Type;
