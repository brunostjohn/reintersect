import { Schema } from "effect";

export const CodingRepositorySummarySchema = Schema.Struct({
  repositoryId: Schema.String,
  owner: Schema.String,
  name: Schema.String,
  fullName: Schema.String,
  defaultBranch: Schema.String,
  private: Schema.Boolean,
});

export type CodingRepositorySummary = Schema.Schema.Type<typeof CodingRepositorySummarySchema>;
