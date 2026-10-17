import type { Either, Option, Redacted } from "effect";
import type { GithubRepositoryUnavailableReason } from "./errors";
import type { HostedRepositoryGithubLocation, HostedRepositoryLocation } from "./model";

export type HostedRepositoryKind = "AppSource" | "AgentArtifact";

export type HostedRepositoryProvider = "CodeStorage" | "GitHub";

export type HostedRepositoryStatus = "Active" | "Moving" | "Moved" | "Retired";

export type HostedRepositoryAccess = "read" | "write";

export type HostedPushRefusal = "inactive" | "not-empty" | "branch-missing";

export type HostedRepositoryTrustWiring = "added" | "existing" | "limit-reached";

export interface HostedRepositoryLinkedApp {
  readonly appId: string;
  readonly ownerMemberId: Option.Option<string>;
  readonly archived: boolean;
}

export interface HostedRepositoryRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly createdByMemberId: Option.Option<string>;
  readonly kind: HostedRepositoryKind;
  readonly name: string;
  readonly location: HostedRepositoryLocation;
  readonly defaultBranch: string;
  readonly headSha: Option.Option<string>;
  readonly lastPushedAt: Option.Option<Date>;
  readonly status: HostedRepositoryStatus;
  readonly movedToId: Option.Option<string>;
  readonly linkedApp: Option.Option<HostedRepositoryLinkedApp>;
  readonly createdAt: Date;
}

export interface HostedRepositoryRow {
  readonly id: string;
  readonly organizationId: string;
  readonly createdByMemberId: string | null;
  readonly kind: HostedRepositoryKind;
  readonly provider: HostedRepositoryProvider;
  readonly name: string;
  readonly codeStorageName: string | null;
  readonly githubOwner: string | null;
  readonly githubName: string | null;
  readonly githubRepositoryId: string | null;
  readonly defaultBranch: string;
  readonly headSha: string | null;
  readonly lastPushedAt: Date | null;
  readonly status: HostedRepositoryStatus;
  readonly movedToId: string | null;
  readonly createdAt: Date;
  readonly app: {
    readonly id: string;
    readonly ownerMemberId: string | null;
    readonly archivedAt: Date | null;
  } | null;
}

export interface GithubRepositoryTarget {
  readonly installationId: string;
  readonly owner: string;
}

export interface GithubRepositoryNameOptions {
  readonly target: GithubRepositoryTarget;
  readonly name: string;
}

export type GithubRepositoryTargetResult = Either.Either<
  GithubRepositoryTarget,
  GithubRepositoryUnavailableReason
>;

export interface GithubRepositoryFix {
  readonly reason: GithubRepositoryUnavailableReason;
  readonly url: string | null;
}

export interface CreateHostedRepositoryOptions {
  readonly workspaceId: string;
  readonly creatorMemberId: string;
  readonly kind: HostedRepositoryKind;
  readonly name: string;
  readonly preferGithub: boolean;
}

export interface HostedRepositoryCreated {
  readonly repository: HostedRepositoryRecord;
  readonly githubUnavailableReason: Option.Option<GithubRepositoryUnavailableReason>;
}

export interface LoadHostedRepositoryOptions {
  readonly repositoryId: string;
  readonly workspaceId: string;
  readonly memberId: string;
}

export interface ListUsableHostedRepositoriesOptions {
  readonly workspaceId: string;
  readonly memberId: string;
  readonly kind: Option.Option<HostedRepositoryKind>;
  readonly appId: Option.Option<string>;
  readonly limit: number;
}

export interface HostedRepositoryCredentialsOptions {
  readonly repository: HostedRepositoryRecord;
  readonly access: HostedRepositoryAccess;
}

export interface HostedRepositoryGitCredential {
  readonly provider: HostedRepositoryProvider;
  readonly remoteUrl: string;
  readonly username: string;
  readonly password: Redacted.Redacted<string>;
  readonly authorization: Redacted.Redacted<string>;
  readonly expiresAt: Date;
}

export interface RemoteHead {
  readonly ref: string;
  readonly sha: string;
}

export interface PlanHostedPushOptions {
  readonly repository: HostedRepositoryRecord;
  readonly remoteHeads: ReadonlyArray<RemoteHead>;
}

export interface RecordHostedPushOptions {
  readonly repository: HostedRepositoryRecord;
  readonly headSha: string;
  readonly bootstrap: boolean;
}

export interface PrepareMoveTargetOptions {
  readonly source: HostedRepositoryRecord;
  readonly owner: string;
  readonly name: string;
}

export interface CompleteMoveOptions {
  readonly source: HostedRepositoryRecord;
  readonly target: HostedRepositoryRecord;
  readonly headSha: Option.Option<string>;
}

export interface WireDeploysOptions {
  readonly location: HostedRepositoryGithubLocation;
  readonly defaultBranch: string;
  readonly appId: string;
}

export interface HostedRepositoryDeploysWired {
  readonly trust: HostedRepositoryTrustWiring;
}
