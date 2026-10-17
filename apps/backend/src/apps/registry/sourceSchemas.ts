import { GithubRepositoryUnavailableReason } from "@reintersect/effect/services/hostedRepositoryErrors";
import { Schema } from "effect";
import { AppIdSchema } from "./schemas";

export const APP_SOURCE_REPOSITORY_NAME_MAX = 96;

export const AppSourceRepositoryNameSchema = Schema.Trim.pipe(
  Schema.maxLength(APP_SOURCE_REPOSITORY_NAME_MAX),
  Schema.pattern(/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/),
);

export const AppSourceGithubTargetSchema = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("ready"),
    accountLogin: Schema.String,
    suggestedName: Schema.String,
  }),
  Schema.Struct({
    status: Schema.Literal("unavailable"),
    reason: GithubRepositoryUnavailableReason,
    url: Schema.NullOr(Schema.String),
  }),
);

export const MoveAppSourceToGithubPayload = Schema.Struct({
  appId: AppIdSchema,
  repositoryName: AppSourceRepositoryNameSchema,
  wireDeploys: Schema.Boolean,
});

export const MovedAppSourceSchema = Schema.Struct({
  repositoryId: Schema.String,
  state: Schema.Literal("Moving"),
});
