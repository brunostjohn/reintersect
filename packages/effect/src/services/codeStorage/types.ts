import type { HttpClientRequest } from "@effect/platform";
import type { Array, Duration, Option, Redacted } from "effect";
import type { CodeStorageOperation } from "./errors";

export type CodeStorageScope = "git:read" | "git:write" | "repo:write" | "org:read";

export type CodeStorageRefPolicyOperation = "no-force-push" | "no-push" | "verify-sig";

export interface CodeStorageRefPolicy {
  readonly pattern: string;
  readonly ops?: ReadonlyArray<CodeStorageRefPolicyOperation>;
}

export type CodeStorageNamespace = "default" | "ephemeral" | "import";

export type CodeStorageGitAccess = "read" | "write";

export type CodeStorageUpstreamProvider =
  | "github"
  | "gitlab"
  | "bitbucket"
  | "gitea"
  | "forgejo"
  | "codeberg"
  | "sr.ht"
  | "sourcehut";

export interface CodeStorageUpstream {
  readonly provider: CodeStorageUpstreamProvider;
  readonly owner: string;
  readonly name: string;
  readonly host?: string;
  readonly access?: "app" | "public";
}

export interface CodeStorageUpstreamLink {
  readonly provider: string;
  readonly owner?: string;
  readonly name?: string;
}

export interface CodeStorageRepositorySummary {
  readonly name: string;
  readonly defaultBranch: string;
  readonly createdAt: Date;
  readonly upstream: Option.Option<CodeStorageUpstreamLink>;
}

export interface CodeStorageRepository extends CodeStorageRepositorySummary {
  readonly empty: boolean;
}

export interface CreateCodeStorageRepositoryOptions {
  readonly name: string;
  readonly defaultBranch?: string;
  readonly upstream?: CodeStorageUpstream;
}

export interface CodeStorageRepositoryCreated {
  readonly name: string;
  readonly created: boolean;
}

export interface CodeStorageRepositoryDeleted {
  readonly deleted: boolean;
}

export interface ListCodeStorageRepositoriesOptions {
  readonly query?: string;
  readonly cursor?: string;
  readonly limit?: number;
}

export interface CodeStorageRepositoryPage {
  readonly repositories: ReadonlyArray<CodeStorageRepositorySummary>;
  readonly nextCursor: Option.Option<string>;
}

export interface ListCodeStorageBranchesOptions {
  readonly repository: string;
  readonly cursor?: string;
  readonly limit?: number;
  readonly ephemeral?: boolean;
}

export interface CodeStorageBranch {
  readonly name: string;
  readonly headSha: string;
  readonly createdAt: Date;
}

export interface CodeStorageBranchPage {
  readonly branches: ReadonlyArray<CodeStorageBranch>;
  readonly nextCursor: Option.Option<string>;
}

export interface CodeStorageArchiveOptions {
  readonly repository: string;
  readonly ref: string;
  readonly prefix?: string;
  readonly includeGlobs?: ReadonlyArray<string>;
  readonly excludeGlobs?: ReadonlyArray<string>;
}

export interface CodeStorageRemoteOptions {
  readonly repository: string;
  readonly namespace?: CodeStorageNamespace;
}

export interface MintCodeStorageGitCredentialOptions extends CodeStorageRemoteOptions {
  readonly access: CodeStorageGitAccess;
  readonly refPolicies?: ReadonlyArray<CodeStorageRefPolicy>;
}

export interface CodeStorageGitCredential {
  readonly username: string;
  readonly password: Redacted.Redacted<string>;
  readonly authorization: Redacted.Redacted<string>;
  readonly remoteUrl: string;
  readonly expiresAt: Date;
}

export interface CodeStorageTokenRequest {
  readonly key: CryptoKey;
  readonly operation: CodeStorageOperation;
  readonly scopes: Array.NonEmptyReadonlyArray<CodeStorageScope>;
  readonly repository?: string;
  readonly refPolicies?: ReadonlyArray<CodeStorageRefPolicy>;
  readonly lifetime: Duration.Duration;
}

export interface CodeStorageToken {
  readonly token: Redacted.Redacted<string>;
  readonly expiresAt: Date;
}

export interface CodeStorageSendOptions {
  readonly operation: CodeStorageOperation;
  readonly repository?: string;
  readonly scopes: Array.NonEmptyReadonlyArray<CodeStorageScope>;
  readonly request: HttpClientRequest.HttpClientRequest;
}
