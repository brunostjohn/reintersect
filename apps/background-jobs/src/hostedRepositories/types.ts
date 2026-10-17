import type {
  HostedRepositoryAccess,
  HostedRepositoryRecord,
  VercelSandboxInstance,
} from "@reintersect/effect/services";
import type { Option } from "effect";

export interface HostedGitRemote {
  readonly url: string;
  readonly header: string;
  readonly sensitiveValues: ReadonlyArray<string>;
}

export interface WithHostedRepositoryAccessOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly repository: HostedRepositoryRecord;
  readonly access: HostedRepositoryAccess;
}

export interface HostedCommitIdentity {
  readonly name: string;
  readonly email: string;
}

export interface PrepareHostedCheckoutOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly repository: HostedRepositoryRecord;
  readonly path: string;
}

export interface HostedFolderOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly repositoryId: string;
  readonly path: string;
}

export interface StartHostedCheckoutOptions extends HostedFolderOptions {
  readonly branch: string;
}

export interface CommitHostedCheckoutOptions extends HostedFolderOptions {
  readonly message: string;
  readonly author: HostedCommitIdentity;
}

export interface HostedCheckoutOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly repository: HostedRepositoryRecord;
  readonly path: string;
}

export type HostedCloneStatus = "cloned" | "initialized-empty" | "already-cloned";

export interface HostedCloneResult {
  readonly status: HostedCloneStatus;
  readonly path: string;
  readonly branch: string;
  readonly headSha: Option.Option<string>;
}

export type HostedPullStatus = "up-to-date" | "fast-forwarded" | "diverged" | "remote-empty";

export interface HostedPullResult {
  readonly status: HostedPullStatus;
  readonly headSha: Option.Option<string>;
  readonly remoteSha: Option.Option<string>;
}

export type HostedPushStatus = "pushed" | "up-to-date";

export interface HostedPushResult {
  readonly status: HostedPushStatus;
  readonly headSha: string;
  readonly bootstrap: boolean;
  readonly recorded: boolean;
}

export interface MoveHostedRepositoryOptions {
  readonly repositoryId: string;
  readonly owner: string;
  readonly name: string;
  readonly wireDeploys: boolean;
  readonly memberId: string;
}

export interface HostedMirrorResult {
  readonly headSha: Option.Option<string>;
}
