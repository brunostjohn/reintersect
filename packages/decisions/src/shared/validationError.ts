import { Schema } from "effect";
import { DecisionValidationIssueSchema } from "./types";

export class DecisionExtractionShapeError extends Schema.TaggedError<DecisionExtractionShapeError>()(
  "DecisionExtractionShapeError",
  { issue: DecisionValidationIssueSchema },
) {}

export class DecisionValidationError extends Schema.TaggedError<DecisionValidationError>()(
  "DecisionValidationError",
  { issues: Schema.Array(DecisionValidationIssueSchema).pipe(Schema.minItems(1)) },
) {}
