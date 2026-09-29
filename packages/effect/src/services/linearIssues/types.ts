import type {
  LinearIssueSearchFilter,
  LinearReferenceTarget,
} from "#schema/externalReferences/linear";
import type { LinearAssigneeResponse } from "./assignee";
import type {
  LinearCycleResponse,
  LinearProjectResponse,
  LinearTeamCycleResponse,
} from "./entities";
import type { LinearIssueResponse } from "./response";
import type { LinearSearchResponse } from "./search";

export interface ReadLinearAssigneeMembershipOptions {
  readonly response: typeof LinearAssigneeResponse.Type;
  readonly accountExternalId: string;
  readonly assigneeId: string;
}

export interface SearchLinearIssuesOptions {
  readonly orgId: string;
  readonly query: string;
  readonly filter: LinearIssueSearchFilter;
  readonly memberId: string;
  readonly cursor?: string;
}

export interface ReadLinearSearchResultsOptions {
  readonly response: typeof LinearSearchResponse.Type;
  readonly accountExternalId: string;
  readonly target?: LinearReferenceTarget;
}

export interface ReadLinearExactSearchResultsOptions {
  readonly response: typeof LinearIssueResponse.Type;
  readonly accountExternalId: string;
  readonly target: LinearReferenceTarget;
  readonly filter: LinearIssueSearchFilter;
  readonly assigneeId: string | null;
}

export interface ResolveLinearIssueOptions {
  readonly orgId: string;
  readonly target: LinearReferenceTarget;
}

export interface ReadLinearIssueMaterialOptions {
  readonly orgId: string;
  readonly identifier: string;
}

export interface ReadLinearIssueDetailsOptions {
  readonly response: typeof LinearIssueResponse.Type;
  readonly accountExternalId: string;
  readonly target: LinearReferenceTarget;
}

export interface ResolveLinearProjectOptions {
  readonly orgId: string;
  readonly id: string;
}

export interface ResolveLinearCycleOptions {
  readonly orgId: string;
  readonly id: string;
  readonly url?: string;
}

export interface ReadLinearProjectDetailsOptions {
  readonly response: typeof LinearProjectResponse.Type;
  readonly accountExternalId: string;
}

export interface ReadLinearCycleDetailsOptions {
  readonly response: typeof LinearCycleResponse.Type;
  readonly accountExternalId: string;
  readonly url?: string;
}

export interface ReadLinearTeamCycleDetailsOptions {
  readonly response: typeof LinearTeamCycleResponse.Type;
  readonly accountExternalId: string;
  readonly url?: string;
}
