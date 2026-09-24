import type { ReadLinearExactSearchResultsOptions, ReadLinearSearchResultsOptions } from "./types";
import { Array, Effect, Schema } from "effect";
import {
  ExternalReferenceUnavailable,
  ExternalReferenceWorkspaceMismatch,
  LinearIssueSearchCursor,
} from "#schema/externalReferences/index";
import { isLinearEntityNotFound, LinearGraphQLErrors, linearGraphQLFailure } from "./errors";
import { LinearIssueFields, readLinearIssueDetails } from "./response";

export const LinearSearchResponse = Schema.Struct({
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        organization: Schema.Struct({ id: Schema.String }),
        issues: Schema.Struct({
          nodes: Schema.Array(LinearIssueFields).pipe(Schema.maxItems(20)),
          pageInfo: Schema.Struct({
            hasNextPage: Schema.Boolean,
            endCursor: Schema.NullOr(LinearIssueSearchCursor),
          }),
        }),
      }),
    ),
  ),
  errors: Schema.optional(LinearGraphQLErrors),
});

export const readLinearSearchResults = Effect.fn("linearIssues.readSearchResults")(function* ({
  response,
  accountExternalId,
  target,
}: ReadLinearSearchResultsOptions) {
  if (response.errors?.length) return yield* linearGraphQLFailure(response.errors);
  if (!response.data) {
    return yield* new ExternalReferenceUnavailable({ message: "Linear could not search issues" });
  }
  if (response.data.organization.id !== accountExternalId) {
    return yield* new ExternalReferenceWorkspaceMismatch({
      message: "Search does not belong to the connected Linear workspace",
    });
  }

  const { organization } = response.data;
  const issues = yield* Effect.forEach(response.data.issues.nodes, (issue) =>
    readLinearIssueDetails({
      response: { data: { organization, issue } },
      accountExternalId,
      target: target ?? { provider: "linear", identifier: issue.identifier },
    }),
  );

  const { pageInfo } = response.data.issues;

  if (pageInfo.hasNextPage && !pageInfo.endCursor)
    return yield* new ExternalReferenceUnavailable({ message: "Linear pagination is unavailable" });

  return { issues, nextCursor: pageInfo.hasNextPage ? pageInfo.endCursor : null };
});

export const readLinearExactSearchResults = Effect.fn("linearIssues.readExactSearchResults")(
  function* ({
    response,
    accountExternalId,
    target,
    filter,
    assigneeId,
  }: ReadLinearExactSearchResultsOptions) {
    if (!response.data && response.errors && isLinearEntityNotFound(response.errors, "issue")) {
      return { issues: [], nextCursor: null };
    }

    const result = yield* readLinearSearchResults({
      response: {
        ...response,
        data: response.data && {
          organization: response.data.organization,
          issues: {
            nodes: Array.fromNullable(response.data.issue),
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        },
      },
      accountExternalId,
      target,
    });
    const issue = response.data?.issue;
    const matchesScope =
      issue &&
      !issue.archivedAt &&
      !issue.trashed &&
      (filter !== "assigned" || issue.assignee?.id === assigneeId) &&
      (filter !== "active" || ["triage", "unstarted", "started"].includes(issue.state.type));

    return { ...result, issues: matchesScope ? result.issues : [] };
  },
);
