import { Schema } from "effect";
import { AppGithubRepositorySchema, AppIdSchema } from "./schemas";

export const ListAppGithubRepositoriesPayload = Schema.Struct({
  appId: AppIdSchema,
  refresh: Schema.optional(Schema.Boolean),
});

export const AppGithubRepositoryOptionSchema = Schema.Struct({
  repositoryId: Schema.String,
  owner: Schema.String,
  ownerAvatarUrl: Schema.String,
  name: Schema.String,
  fullName: Schema.String,
  defaultBranch: Schema.String,
  private: Schema.Boolean,
});

export const AppGithubRepositoriesSchema = Schema.Union(
  Schema.TaggedStruct("Connected", {
    repositories: Schema.Array(AppGithubRepositoryOptionSchema),
    accessUrl: Schema.NullOr(Schema.String),
  }),
  Schema.TaggedStruct("NotConnected", { canConnect: Schema.Boolean }),
);

export const ListAppGithubTrustScopesPayload = Schema.Struct({
  appId: AppIdSchema,
  repository: AppGithubRepositorySchema,
});

export const AppGithubTrustScopesSchema = Schema.Struct({
  defaultBranch: Schema.String,
  branches: Schema.Array(Schema.String),
  environments: Schema.Array(Schema.String),
});
