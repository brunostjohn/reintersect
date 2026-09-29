import type { GithubReferenceTarget, GithubSearchFilter } from "#schema/externalReferences/github";
import type { CodingRepositorySummary } from "#types/codingRepositories";
import type { GithubReviewsResponse } from "./reviews";

export interface ReadGithubMaterialOptions {
  readonly orgId: string;
  readonly target: GithubReferenceTarget;
}

export interface ResolveGithubReferenceOptions {
  readonly orgId: string;
  readonly target: GithubReferenceTarget;
}

export interface SearchGithubOptions {
  readonly orgId: string;
  readonly memberId?: string;
  readonly query: string;
  readonly filter: GithubSearchFilter;
  readonly repositories: ReadonlyArray<CodingRepositorySummary>;
}

export interface ReadRunJobsOptions {
  readonly repoUrl: string;
  readonly runId: number;
  readonly runAttempt: number;
}

export interface ReadFileLastCommitOptions {
  readonly repoUrl: string;
  readonly ref: string;
  readonly path: string;
}

export interface SummarizeGithubReviewsOptions {
  readonly reviews: typeof GithubReviewsResponse.Type;
  readonly requestedReviewers: ReadonlyArray<string>;
}
