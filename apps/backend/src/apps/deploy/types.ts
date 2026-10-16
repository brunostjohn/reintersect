import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type { AppReleaseTarget, PublishableApp } from "#apps/registry/types";

export interface GithubDeploySubject {
  readonly ref: string;
  readonly environment: string | null;
  readonly baseRef: string | null;
  readonly previewOnly: boolean;
}

export interface GithubTrustRule {
  readonly ref: string | null;
  readonly environment: string | null;
  readonly defaultBranch: string | null;
}

export interface StoredGithubTrust extends GithubTrustRule {
  readonly id: string;
}

export interface GithubDeployAccess {
  readonly previewOnly: boolean;
}

export interface RefreshTrustDefaultBranchOptions {
  readonly workspaceId: string;
  readonly repository: string;
  readonly repositoryId: string;
  readonly trusts: ReadonlyArray<StoredGithubTrust>;
}

export interface ExchangeGithubOidcTokenOptions {
  readonly appId: string;
  readonly token: string;
}

export interface DeployAppVersionOptions {
  readonly appId: string;
  readonly manifest: ReintersectAppManifest;
  readonly target: AppReleaseTarget;
  readonly compatDate: string;
  readonly bundlePath: string;
}

export interface HostedReleaseOptions {
  readonly app: PublishableApp;
  readonly manifest: ReintersectAppManifest;
  readonly target: AppReleaseTarget;
}
