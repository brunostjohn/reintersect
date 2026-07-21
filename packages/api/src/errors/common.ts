import { Data, Schema } from "effect";

/** Schema for the property/index path attached to an API error. */
export const ReintersectApiErrorPathSchema = Schema.Data(
  Schema.Array(Schema.Union(Schema.String, Schema.JsonNumber)),
);

/** Schema for one sanitized request-validation issue. */
export const ReintersectApiValidationIssueSchema = Schema.Struct({
  message: Schema.String,
  path: ReintersectApiErrorPathSchema,
});

export const commonErrorFields = {
  message: Schema.String,
  path: ReintersectApiErrorPathSchema,
} as const;

export const makeReintersectApiErrorPath = (path: ReadonlyArray<string | number> = []) =>
  Data.array(path);

export const makeReintersectApiValidationIssue = (
  message: string,
  path: ReadonlyArray<string | number> = [],
) => Data.struct({ message, path: makeReintersectApiErrorPath(path) });
