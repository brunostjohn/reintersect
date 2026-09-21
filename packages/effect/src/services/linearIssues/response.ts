import type { ReadLinearIssueDetailsOptions } from "./types";
import { Array, Effect, Option, Schema } from "effect";
import {
  ExternalReferenceInvalidTarget,
  ExternalReferenceNotFound,
  ExternalReferenceUnavailable,
  ExternalReferenceWorkspaceMismatch,
  parseExternalReferenceUrl,
} from "#schema/externalReferences/index";
import {
  LinearReferenceColor,
  LinearReferenceDetails,
  LinearStatusType,
} from "#schema/externalReferences/linear";
import { isLinearIssueNotFound, LinearGraphQLErrors, linearGraphQLFailure } from "./errors";

const NamedEntity = Schema.Struct({ name: Schema.String });

export const LinearIssueFields = Schema.Struct({
  identifier: Schema.String,
  previousIdentifiers: Schema.Array(Schema.String),
  url: Schema.String,
  title: Schema.String,
  description: Schema.NullOr(Schema.String),
  priorityLabel: Schema.String,
  priority: Schema.Literal(0, 1, 2, 3, 4),
  updatedAt: Schema.String,
  archivedAt: Schema.NullOr(Schema.String),
  trashed: Schema.NullOr(Schema.Boolean),
  state: Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    type: Schema.String,
    color: Schema.String,
  }),
  assignee: Schema.NullOr(Schema.Struct({ id: Schema.String, name: Schema.String })),
  project: Schema.NullOr(NamedEntity),
  team: Schema.Struct({
    name: Schema.String,
  }),
});

export const LinearIssueResponse = Schema.Struct({
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        organization: Schema.Struct({ id: Schema.String }),
        issue: Schema.NullOr(LinearIssueFields),
      }),
    ),
  ),
  errors: Schema.optional(LinearGraphQLErrors),
});

export const readLinearIssueDetails = Effect.fn("linearIssues.readDetails")(function* ({
  response,
  accountExternalId,
  target,
}: ReadLinearIssueDetailsOptions) {
  if (!response.data && response.errors && isLinearIssueNotFound(response.errors)) {
    return yield* new ExternalReferenceNotFound({
      message: "Issue was not found or is inaccessible",
    });
  }
  if (response.errors?.length) return yield* linearGraphQLFailure(response.errors);
  if (!response.data) {
    return yield* new ExternalReferenceUnavailable({
      message: "Linear could not resolve this issue",
    });
  }
  if (response.data.organization.id !== accountExternalId) {
    return yield* new ExternalReferenceWorkspaceMismatch({
      message: "Issue does not belong to the connected Linear workspace",
    });
  }

  const { issue } = response.data;

  if (!issue)
    return yield* new ExternalReferenceNotFound({
      message: "Issue was not found or is inaccessible",
    });

  const canonical = yield* parseLinearIssueUrl(issue.url);
  const requestedUrl = target.url ? yield* parseLinearIssueUrl(target.url) : null;
  const identifier = target.identifier.toUpperCase();
  const currentIdentifier = issue.identifier.toUpperCase();
  const matchesIdentifier =
    currentIdentifier === identifier ||
    Array.some(issue.previousIdentifiers, (previous) => previous.toUpperCase() === identifier);

  if (
    canonical.identifier !== currentIdentifier ||
    !matchesIdentifier ||
    (requestedUrl && requestedUrl.workspace !== canonical.workspace)
  ) {
    return yield* new ExternalReferenceWorkspaceMismatch({
      message: "Issue does not match the connected Linear workspace",
    });
  }

  const updated = Schema.decodeUnknownOption(Schema.DateFromString.pipe(Schema.validDate()))(
    issue.updatedAt,
  );

  return LinearReferenceDetails.make({
    provider: "linear",
    identifier: issue.identifier,
    url: `${issue.url.split("#")[0]}${requestedUrl?.fragment ?? ""}`,
    title: issue.title,
    description: issue.description?.slice(0, 1200) ?? null,
    status: issue.state.name,
    assignee: issue.assignee?.name ?? null,
    priority: issue.priorityLabel,
    project: issue.project?.name ?? null,
    statusType: Option.getOrNull(Schema.decodeUnknownOption(LinearStatusType)(issue.state.type)),
    statusColor: Option.getOrNull(
      Schema.decodeUnknownOption(LinearReferenceColor)(issue.state.color),
    ),
    priorityValue: issue.priority,
    teamName: issue.team.name.slice(0, 256),
    updatedAt: Option.match(updated, { onNone: () => null, onSome: (date) => date.toISOString() }),
  });
});

export const parseLinearIssueUrl = Effect.fn("linearIssues.parseUrl")(function* (value: string) {
  const target = parseExternalReferenceUrl(value);

  if (!target) {
    return yield* new ExternalReferenceInvalidTarget({ message: "Expected a Linear issue URL" });
  }

  const url = new URL(target.url);

  return {
    workspace: url.pathname.split("/")[1],
    identifier: target.identifier,
    fragment: url.hash,
  };
});
