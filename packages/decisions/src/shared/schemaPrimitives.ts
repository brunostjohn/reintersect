import { Schema } from "effect";

export const invariantFilter =
  <A>(invariants: (value: A) => ReadonlyArray<Schema.FilterIssue>) =>
  (value: A) => {
    const issues = invariants(value);

    return issues.length === 0 ? undefined : issues;
  };

export const IdentifierSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(240));
export const ReferenceIdentifierSchema = Schema.String.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(4096),
);
export const ShortTextSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(600));
export const NarrativeTextSchema = Schema.String.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(4000),
);
export const ConversationTextSchema = Schema.String.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(150_000),
);
