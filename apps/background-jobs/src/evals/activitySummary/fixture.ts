import { ActivitySubjectKindSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";

export const ActivitySummaryEvalFixtureSchema = Schema.Struct({
  description: Schema.String,
  subjectKind: ActivitySubjectKindSchema,
  title: Schema.NullOr(Schema.String),
  previousSummary: Schema.NullOr(Schema.String),
  items: Schema.Array(Schema.Struct({ author: Schema.String, text: Schema.String })),
  budget: Schema.Struct({
    generationCount: Schema.Number,
    minutesSinceLastSummary: Schema.NullOr(Schema.Number),
  }),
  expected: Schema.Struct({
    generates: Schema.Boolean,
    mentions: Schema.Array(Schema.String),
    omits: Schema.Array(Schema.String),
  }),
});

export type ActivitySummaryEvalFixture = typeof ActivitySummaryEvalFixtureSchema.Type;
