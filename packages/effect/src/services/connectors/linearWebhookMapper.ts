import type { ConnectorMemoryEvent, ConnectorMemoryJobEvent } from "#schema/connectorEvents";
import type { WebhookPayload as LinearWebhookPayload } from "#schema/linear/index";
import { Array, Option } from "effect";
import {
  ConnectorResourceRemovedSchema,
  linearIssueRef,
  linearStateColor,
} from "#schema/connectorEvents";
import { extractReintersectLinks } from "#schema/reintersectLinks";
import { appUrl, shareUrl } from "#utils/appUrl";
import { connectorAuthor, optionalField } from "./authors";
import { connectorBodyLinks, connectorComment } from "./comments";

type LinearIssuePayload = Extract<LinearWebhookPayload, { type: "Issue" }>;

type LinearCommentPayload = Extract<LinearWebhookPayload, { type: "Comment" }>;

type LinearActor = NonNullable<LinearCommentPayload["actor"]>;

const linearApplicationActor = (actor: LinearActor | null | undefined) =>
  Option.filter(Option.fromNullable(actor), (value) => !("email" in value));

const linearActorName = (actor: LinearActor) => ("service" in actor ? actor.service : actor.name);

const removedIssue = (issue: LinearIssuePayload["data"]) =>
  ConnectorResourceRemovedSchema.make({
    provider: "linear",
    externalRef: linearIssueRef(issue.identifier),
    eventId: "removed",
  });

const mapIssue = (payload: LinearIssuePayload): Option.Option<ConnectorMemoryJobEvent> => {
  const issue = payload.data;

  if (payload.action === "remove") return Option.some(removedIssue(issue));

  if (payload.action !== "create" && payload.action !== "update") {
    return Option.none<ConnectorMemoryJobEvent>();
  }

  return Option.some({
    provider: "linear" as const,
    externalRef: linearIssueRef(issue.identifier),
    eventId: payload.action === "create" ? "created" : `updated:${issue.updatedAt}`,
    action: payload.action === "create" ? "created" : "updated",
    title: issue.title,
    body: issue.description ?? "",
    comments: [],
    author: connectorAuthor(issue.creator),
    url: issue.url,
    createdAt: issue.createdAt,
    updatedAt: issue.updatedAt,
    reintersectLinks: extractReintersectLinks({
      origin: appUrl,
      shareOrigin: shareUrl,
      texts: [issue.description ?? ""],
    }),
    bodyLinks: connectorBodyLinks([issue.description ?? ""]),
    archived: issue.archivedAt != null || issue.trashed === true,
    linear: {
      issueId: issue.id,
      teamId: issue.teamId,
      identifier: issue.identifier,
      priority: issue.priority,
      labels: Array.map(issue.labels, ({ name }) => name),
      ...optionalField("state", issue.state.name),
      ...optionalField("stateType", issue.state.type),
      ...optionalField("stateColor", linearStateColor(issue.state.color)),
      ...optionalField("teamKey", issue.team?.key),
      ...optionalField("assigneeName", issue.assignee?.name),
    },
  } satisfies ConnectorMemoryEvent);
};

const mapComment = (payload: LinearCommentPayload): Option.Option<ConnectorMemoryEvent> => {
  const comment = payload.data;
  const { issue } = comment;
  const applicationActor = linearApplicationActor(payload.actor);
  const botActor = Option.fromNullable(comment.botActor);

  if (
    (payload.action !== "create" && payload.action !== "update") ||
    issue === null ||
    issue === undefined
  ) {
    return Option.none<ConnectorMemoryEvent>();
  }

  return Option.some({
    provider: "linear" as const,
    externalRef: linearIssueRef(issue.identifier),
    eventId:
      payload.action === "create"
        ? `comment:${comment.id}`
        : `comment:${comment.id}:updated:${comment.updatedAt}`,
    action: "commented",
    title: issue.title,
    body: "",
    comments: [
      connectorComment({
        author: connectorAuthor(comment.user),
        body: comment.body,
        bot: Option.isSome(botActor) || Option.isSome(applicationActor),
        botName: Option.getOrUndefined(
          Option.orElse(botActor, () => Option.flatMapNullable(applicationActor, linearActorName)),
        ),
        createdAt: comment.createdAt,
        id: comment.id,
      }),
    ],
    author: connectorAuthor(comment.user),
    url: issue.url,
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
    reintersectLinks: extractReintersectLinks({
      origin: appUrl,
      shareOrigin: shareUrl,
      texts: [comment.body],
    }),
    bodyLinks: [],
    archived: comment.archivedAt != null,
    linear: {
      issueId: issue.id,
      teamId: issue.teamId,
      identifier: issue.identifier,
    },
  } satisfies ConnectorMemoryEvent);
};

export const mapLinearConnectorEvent = (
  payload: LinearWebhookPayload,
): Option.Option<ConnectorMemoryJobEvent> => {
  if ("_tag" in payload) return Option.none<ConnectorMemoryJobEvent>();
  if (payload.type === "Issue") return mapIssue(payload);
  if (payload.type === "Comment") return mapComment(payload);

  return Option.none<ConnectorMemoryJobEvent>();
};
