import type { CodeStorageBranch, CodeStorageRepositorySummary } from "./types";
import { Option, Schema } from "effect";

export const WireProblemSchema = Schema.Struct({ code: Schema.optional(Schema.String) });

const WireUpstreamSchema = Schema.Struct({
  provider: Schema.String,
  owner: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
});

export const WireRepositorySchema = Schema.Struct({
  repo_name: Schema.String,
  default_branch: Schema.String,
  created_at: Schema.Date,
  upstream: Schema.optional(WireUpstreamSchema),
});

export const WireRepositoryListSchema = Schema.Struct({
  repos: Schema.Array(WireRepositorySchema),
  has_more: Schema.Boolean,
  next_cursor: Schema.optional(Schema.String),
});

export const WireRepositoryCreatedSchema = Schema.Struct({ repo_name: Schema.String });

export const WireRepositoryDeletedSchema = Schema.Struct({ repo_name: Schema.String });

const WireBranchSchema = Schema.Struct({
  name: Schema.String,
  head_sha: Schema.String,
  created_at: Schema.Date,
});

export const WireBranchListSchema = Schema.Struct({
  branches: Schema.Array(WireBranchSchema),
  has_more: Schema.Boolean,
  next_cursor: Schema.optional(Schema.String),
});

export const WireMessageSchema = Schema.Struct({ message: Schema.String });

interface WirePage {
  readonly has_more: boolean;
  readonly next_cursor?: string;
}

export const nextCursorOf = ({ has_more, next_cursor }: WirePage) =>
  Option.fromNullable(next_cursor).pipe(Option.filter(() => has_more));

export const toCodeStorageRepositorySummary = (repository: typeof WireRepositorySchema.Type) =>
  ({
    name: repository.repo_name,
    defaultBranch: repository.default_branch,
    createdAt: repository.created_at,
    upstream: Option.fromNullable(repository.upstream),
  }) satisfies CodeStorageRepositorySummary;

export const toCodeStorageBranch = (branch: typeof WireBranchSchema.Type) =>
  ({
    name: branch.name,
    headSha: branch.head_sha,
    createdAt: branch.created_at,
  }) satisfies CodeStorageBranch;
