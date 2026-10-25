import { Schema } from "effect";

export class PersonNotFound extends Schema.TaggedError<PersonNotFound>()("PersonNotFound", {
  personId: Schema.optional(Schema.String),
  memberId: Schema.optional(Schema.String),
  message: Schema.String,
}) {}

export const PersonMergeConflictReason = Schema.Literal(
  "source_merged",
  "target_merged",
  "member_source",
);
export type PersonMergeConflictReason = typeof PersonMergeConflictReason.Type;

export class PersonMergeConflict extends Schema.TaggedError<PersonMergeConflict>()(
  "PersonMergeConflict",
  {
    sourceId: Schema.String,
    targetId: Schema.String,
    reason: PersonMergeConflictReason,
    message: Schema.String,
  },
) {}
