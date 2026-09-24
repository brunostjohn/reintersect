import type { ReadLinearIssueDetailsOptions } from "./types";
import { Array, Effect, Option, Schema } from "effect";
import {
  ExternalReferenceInvalidTarget,
  ExternalReferenceNotFound,
  ExternalReferenceUnavailable,
  ExternalReferenceWorkspaceMismatch,
  parseExternalReferenceUrl,
} from "#schema/externalReferences/index";
import { LinearReferenceDetails, LinearStatusType } from "#schema/externalReferences/linear";
import { isLinearEntityNotFound, LinearGraphQLErrors, linearGraphQLFailure } from "./errors";
import {
  LINEAR_LABEL_LIMIT,
  LINEAR_NAME_LIMIT,
  LINEAR_PREVIOUS_IDENTIFIER_LIMIT,
  linearColor,
  linearDate,
  linearEstimate,
  linearId,
  linearName,
  linearTimestamp,
  linearUrl,
} from "./values";

const NullableText = Schema.NullOr(Schema.String);
const OptionalText = Schema.optional(NullableText);

export const LinearIssueFields = Schema.Struct({
  identifier: Schema.String,
  previousIdentifiers: Schema.Array(Schema.String),
  url: Schema.String,
  title: Schema.String,
  description: NullableText,
  priorityLabel: Schema.String,
  priority: Schema.Literal(0, 1, 2, 3, 4),
  createdAt: OptionalText,
  updatedAt: Schema.String,
  archivedAt: NullableText,
  trashed: Schema.NullOr(Schema.Boolean),
  estimate: Schema.optional(Schema.NullOr(Schema.Number)),
  dueDate: OptionalText,
  state: Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    type: Schema.String,
    color: Schema.String,
  }),
  assignee: Schema.NullOr(Schema.Struct({ id: Schema.String, name: Schema.String })),
  creator: Schema.optional(
    Schema.NullOr(
      Schema.Struct({ id: Schema.String, name: Schema.String, avatarUrl: OptionalText }),
    ),
  ),
  parent: Schema.optional(Schema.NullOr(Schema.Struct({ identifier: Schema.String }))),
  project: Schema.NullOr(
    Schema.Struct({
      id: Schema.optional(Schema.String),
      name: Schema.String,
      url: OptionalText,
    }),
  ),
  cycle: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        id: Schema.String,
        name: NullableText,
        number: Schema.Number,
        startsAt: OptionalText,
        endsAt: OptionalText,
      }),
    ),
  ),
  labels: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        nodes: Schema.Array(
          Schema.Struct({ id: Schema.String, name: Schema.String, color: OptionalText }),
        ),
      }),
    ),
  ),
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

type LinearIssue = typeof LinearIssueFields.Type;

const issueCycle = (cycle: LinearIssue["cycle"]) => {
  if (!cycle) return null;

  const id = linearId(cycle.id);

  if (!(id && Number.isSafeInteger(cycle.number)) || cycle.number < 0) return null;

  return {
    id,
    name: linearName(cycle.name),
    number: cycle.number,
    startsAt: linearTimestamp(cycle.startsAt),
    endsAt: linearTimestamp(cycle.endsAt),
  };
};

const issueLabels = (labels: LinearIssue["labels"]) =>
  Array.filterMap(Array.take(labels?.nodes ?? [], LINEAR_LABEL_LIMIT), (label) =>
    Option.map(Option.fromNullable(linearId(label.id)), (id) => ({
      id,
      name: label.name.slice(0, LINEAR_NAME_LIMIT),
      color: linearColor(label.color),
    })),
  );

const linearIssueDetails = (issue: LinearIssue, url: string) =>
  LinearReferenceDetails.make({
    provider: "linear",
    identifier: issue.identifier,
    url,
    title: issue.title,
    description: issue.description?.slice(0, 1200) ?? null,
    status: issue.state.name,
    assignee: issue.assignee?.name ?? null,
    priority: issue.priorityLabel,
    project: issue.project?.name ?? null,
    statusType: Option.getOrNull(Schema.decodeUnknownOption(LinearStatusType)(issue.state.type)),
    statusColor: linearColor(issue.state.color),
    priorityValue: issue.priority,
    teamName: issue.team.name.slice(0, LINEAR_NAME_LIMIT),
    updatedAt: linearTimestamp(issue.updatedAt),
    createdAt: linearTimestamp(issue.createdAt),
    archivedAt: linearTimestamp(issue.archivedAt),
    trashed: issue.trashed,
    estimate: linearEstimate(issue.estimate),
    dueDate: linearDate(issue.dueDate),
    parentIdentifier: linearName(issue.parent?.identifier),
    previousIdentifiers: Array.map(
      Array.take(issue.previousIdentifiers, LINEAR_PREVIOUS_IDENTIFIER_LIMIT),
      (previous) => previous.slice(0, LINEAR_NAME_LIMIT),
    ),
    projectId: linearId(issue.project?.id),
    projectUrl: linearUrl(issue.project?.url),
    cycle: issueCycle(issue.cycle),
    labels: issueLabels(issue.labels),
    assigneeId: linearId(issue.assignee?.id),
    creatorId: linearId(issue.creator?.id),
    creatorName: linearName(issue.creator?.name),
    creatorAvatarUrl: linearUrl(issue.creator?.avatarUrl),
  });

export const readLinearIssueDetails = Effect.fn("linearIssues.readDetails")(function* ({
  response,
  accountExternalId,
  target,
}: ReadLinearIssueDetailsOptions) {
  if (!response.data && response.errors && isLinearEntityNotFound(response.errors, "issue")) {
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

  return linearIssueDetails(issue, `${issue.url.split("#")[0]}${requestedUrl?.fragment ?? ""}`);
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
