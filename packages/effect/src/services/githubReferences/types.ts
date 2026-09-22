import type { GithubReferenceTarget } from "#schema/externalReferences/github";

export interface ResolveGithubReferenceOptions {
  readonly orgId: string;
  readonly target: GithubReferenceTarget;
}

export interface ReadRunJobsOptions {
  readonly repoUrl: string;
  readonly runId: number;
  readonly runAttempt: number;
}
