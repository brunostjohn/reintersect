import { Schema } from "effect";
import { DecisionValidationIssueSchema } from "./types";

export class DecisionExtractionShapeError extends Schema.TaggedError<DecisionExtractionShapeError>()(
  "DecisionExtractionShapeError",
  {
    field: Schema.String,
    reason: Schema.String,
  },
) {}

export class DecisionExtractionValidationError extends Schema.TaggedError<DecisionExtractionValidationError>()(
  "DecisionExtractionValidationError",
  { issues: Schema.Array(Schema.String).pipe(Schema.minItems(1)) },
) {}

export class DecisionValidationError extends Schema.TaggedError<DecisionValidationError>()(
  "DecisionValidationError",
  { issues: Schema.Array(DecisionValidationIssueSchema).pipe(Schema.minItems(1)) },
) {}
