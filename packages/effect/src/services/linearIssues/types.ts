import type {
  LinearIssueSearchFilter,
  LinearReferenceTarget,
} from "#schema/externalReferences/linear";
import type { LinearAssigneeResponse } from "./assignee";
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

export interface ReadLinearIssueDetailsOptions {
  readonly response: typeof LinearIssueResponse.Type;
  readonly accountExternalId: string;
  readonly target: LinearReferenceTarget;
}
