import type { HttpClientRequest } from "@effect/platform";
import type { Redacted } from "effect";
import type { GithubRepositoriesAppOperation } from "./errors";

export type GithubPermissionLevel = "read" | "write" | "admin";

export type GithubTokenPermissionLevel = "read" | "write";

export type GithubAccountType = "Organization" | "User";

export type GithubRepositorySelection = "all" | "selected";

export interface GithubRepositoriesInstallation {
  readonly installationId: string;
  readonly owner: string;
  readonly ownerType: GithubAccountType;
  readonly repositorySelection: GithubRepositorySelection;
  readonly permissions: Readonly<Record<string, GithubPermissionLevel>>;
}

export interface MintGithubRepositoriesTokenOptions {
  readonly installationId: string;
  readonly permissions: Readonly<Record<string, GithubTokenPermissionLevel>>;
  readonly repositoryIds?: ReadonlyArray<string>;
}

export interface GithubRepositoriesToken {
  readonly token: Redacted.Redacted<string>;
  readonly expiresAt: Date;
}

export interface GithubRepositoryReference {
  readonly installationId: string;
  readonly owner: string;
  readonly name: string;
}

export interface CreateGithubRepositoryOptions extends GithubRepositoryReference {
  readonly description?: string;
}

export interface GithubCreatedRepository {
  readonly repositoryId: string;
  readonly owner: string;
  readonly name: string;
  readonly fullName: string;
  readonly defaultBranch: string;
  readonly htmlUrl: string;
}

export interface SetGithubRepositoryVariableOptions {
  readonly installationId: string;
  readonly repositoryId: string;
  readonly owner: string;
  readonly name: string;
  readonly variable: string;
  readonly value: string;
}

export interface GithubRepositoriesSendOptions {
  readonly operation: GithubRepositoriesAppOperation;
  readonly request: HttpClientRequest.HttpClientRequest;
  readonly bearer: Redacted.Redacted<string>;
}
