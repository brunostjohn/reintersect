import type {
  CodeStorageArchiveOptions,
  CodeStorageScope,
  CodeStorageSendOptions,
  CreateCodeStorageRepositoryOptions,
  ListCodeStorageBranchesOptions,
  ListCodeStorageRepositoriesOptions,
} from "./types";
import { HttpClientRequest } from "@effect/platform";
import { Option } from "effect";
import { codeStorageApiUrl, codeStorageRepositoryUrl } from "./urls";

export const GIT_READ_SCOPES = ["git:read"] as const satisfies ReadonlyArray<CodeStorageScope>;

export const GIT_READ_WRITE_SCOPES = [
  "git:read",
  "git:write",
] as const satisfies ReadonlyArray<CodeStorageScope>;

const GIT_WRITE_SCOPES = ["git:write"] as const satisfies ReadonlyArray<CodeStorageScope>;

const REPO_WRITE_SCOPES = ["repo:write"] as const satisfies ReadonlyArray<CodeStorageScope>;

const ORG_READ_SCOPES = ["org:read"] as const satisfies ReadonlyArray<CodeStorageScope>;

export const createRepositoryRequest = (options: CreateCodeStorageRepositoryOptions) =>
  ({
    operation: "createRepository",
    repository: options.name,
    scopes: REPO_WRITE_SCOPES,
    request: HttpClientRequest.post(codeStorageApiUrl("/repos")).pipe(
      HttpClientRequest.acceptJson,
      HttpClientRequest.bodyUnsafeJson({
        repo_name: options.name,
        default_branch: options.defaultBranch,
        upstream: options.upstream,
      }),
    ),
  }) satisfies CodeStorageSendOptions;

export const getRepositoryRequest = (name: string) =>
  ({
    operation: "getRepository",
    repository: name,
    scopes: GIT_READ_SCOPES,
    request: HttpClientRequest.get(codeStorageRepositoryUrl(name)).pipe(
      HttpClientRequest.acceptJson,
    ),
  }) satisfies CodeStorageSendOptions;

export const deleteRepositoryRequest = (name: string) =>
  ({
    operation: "deleteRepository",
    repository: name,
    scopes: REPO_WRITE_SCOPES,
    request: HttpClientRequest.del(codeStorageRepositoryUrl(name)).pipe(
      HttpClientRequest.acceptJson,
    ),
  }) satisfies CodeStorageSendOptions;

export const listRepositoriesRequest = (options: ListCodeStorageRepositoriesOptions) =>
  ({
    operation: "listRepositories",
    scopes: ORG_READ_SCOPES,
    request: HttpClientRequest.get(codeStorageApiUrl("/repos")).pipe(
      HttpClientRequest.acceptJson,
      HttpClientRequest.setUrlParams({
        q: options.query,
        cursor: options.cursor,
        limit: options.limit,
      }),
    ),
  }) satisfies CodeStorageSendOptions;

export const listBranchesRequest = (options: ListCodeStorageBranchesOptions) =>
  ({
    operation: "listBranches",
    repository: options.repository,
    scopes: GIT_READ_SCOPES,
    request: HttpClientRequest.get(codeStorageRepositoryUrl(options.repository, "/branches")).pipe(
      HttpClientRequest.acceptJson,
      HttpClientRequest.setUrlParams({
        cursor: options.cursor,
        limit: options.limit,
        ephemeral: options.ephemeral,
      }),
    ),
  }) satisfies CodeStorageSendOptions;

export const archiveRequest = (options: CodeStorageArchiveOptions) =>
  ({
    operation: "archive",
    repository: options.repository,
    scopes: GIT_READ_SCOPES,
    request: HttpClientRequest.post(codeStorageRepositoryUrl(options.repository, "/archive")).pipe(
      HttpClientRequest.accept("application/gzip"),
      HttpClientRequest.bodyUnsafeJson({
        ref: options.ref,
        archive: Option.match(Option.fromNullable(options.prefix), {
          onNone: () => undefined,
          onSome: (prefix) => ({ prefix }),
        }),
        include_globs: options.includeGlobs,
        exclude_globs: options.excludeGlobs,
      }),
    ),
  }) satisfies CodeStorageSendOptions;

export const pullUpstreamRequest = (name: string) =>
  ({
    operation: "pullUpstream",
    repository: name,
    scopes: GIT_WRITE_SCOPES,
    request: HttpClientRequest.post(codeStorageRepositoryUrl(name, "/upstream/pull")).pipe(
      HttpClientRequest.acceptJson,
    ),
  }) satisfies CodeStorageSendOptions;

export const detachUpstreamRequest = (name: string) =>
  ({
    operation: "detachUpstream",
    repository: name,
    scopes: REPO_WRITE_SCOPES,
    request: HttpClientRequest.del(codeStorageRepositoryUrl(name, "/upstream")).pipe(
      HttpClientRequest.acceptJson,
    ),
  }) satisfies CodeStorageSendOptions;
