import type { ConnectorMemoryEvent } from "#schema/connectorEvents";
import type { ConnectorResourceDetails } from "#schema/connectorResources";
import { Option } from "effect";
import { parseLinearCommentRef } from "#schema/connectorEvents";
import {
  CONNECTOR_RESOURCE_DETAILS_VERSION,
  ConnectorResourceGithubPullRequestDetailsSchema,
  ConnectorResourceGranolaDetailsSchema,
  ConnectorResourceLinearCommentDetailsSchema,
  ConnectorResourceLinearIssueDetailsSchema,
} from "#schema/connectorResources";
import { optionalField } from "./authors";

const COMMENT_BODY_LIMIT = 1000;

const linearTimestamp = (value: string) => {
  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
};

const linearDetails = (
  event: ConnectorMemoryEvent,
  details: NonNullable<ConnectorMemoryEvent["linear"]>,
) =>
  Option.match(parseLinearCommentRef(event.externalRef), {
    onNone: () =>
      ConnectorResourceLinearIssueDetailsSchema.make({
        version: CONNECTOR_RESOURCE_DETAILS_VERSION,
        kind: "issue",
        issueId: details.issueId,
        teamId: details.teamId,
        ...optionalField("identifier", details.identifier),
        ...optionalField("teamKey", details.teamKey),
        ...optionalField("stateType", details.stateType),
        ...optionalField("stateColor", details.stateColor),
        ...optionalField("priority", details.priority),
        ...optionalField("labels", details.labels),
        ...optionalField("assigneeName", details.assigneeName),
        ...optionalField("createdAt", linearTimestamp(event.createdAt)),
        ...optionalField("updatedAt", linearTimestamp(event.updatedAt)),
      }),
    onSome: ({ commentId, identifier }) =>
      ConnectorResourceLinearCommentDetailsSchema.make({
        version: CONNECTOR_RESOURCE_DETAILS_VERSION,
        kind: "comment",
        identifier,
        commentId,
        body: event.body.slice(0, COMMENT_BODY_LIMIT),
        ...optionalField("authorName", event.author.name),
      }),
  });

export const connectorResourceDetails = (
  event: ConnectorMemoryEvent,
): Option.Option<ConnectorResourceDetails> => {
  const github = Option.map(Option.fromNullable(event.github), (details) =>
    ConnectorResourceGithubPullRequestDetailsSchema.make({
      version: CONNECTOR_RESOURCE_DETAILS_VERSION,
      kind: "pull_request",
      repositoryId: details.repositoryId,
      repositoryFullName: details.repositoryFullName,
      number: details.number,
      ...optionalField("draft", details.draft),
      ...optionalField("merged", details.merged),
      ...optionalField("baseRef", details.baseRef),
      ...optionalField("headRef", details.headRef),
      ...optionalField("createdAt", event.createdAt),
      ...optionalField("updatedAt", event.updatedAt),
    }),
  );
  const linear = Option.map(Option.fromNullable(event.linear), (details) =>
    linearDetails(event, details),
  );
  const granola = Option.map(Option.fromNullable(event.granola), (details) =>
    ConnectorResourceGranolaDetailsSchema.make({
      version: CONNECTOR_RESOURCE_DETAILS_VERSION,
      folderIds: details.folderIds,
      ...optionalField("noteId", details.noteId),
    }),
  );

  return Option.firstSomeOf([github, linear, granola]);
};
