import type { ConnectorMemoryEvent } from "#schema/connectorEvents";
import { Array } from "effect";
import { linearIssueRef, linearStateColor } from "#schema/connectorEvents";
import { extractReintersectLinks } from "#schema/reintersectLinks";
import { appUrl, shareUrl } from "#utils/appUrl";
import { connectorAuthor, optionalField } from "./authors";
import { connectorBodyLinks, connectorComment } from "./comments";

export interface LinearHistoryPersonInput {
  readonly name?: string | null;
  readonly email?: string | null;
}

export interface LinearHistoryBotActorInput {
  readonly name?: string | null;
  readonly type?: string | null;
}

export interface LinearHistoryCommentInput {
  readonly id?: string | null;
  readonly body: string;
  readonly createdAt: string;
  readonly user?: LinearHistoryPersonInput | null;
  readonly botActor?: LinearHistoryBotActorInput | null;
}

export interface LinearHistoryIssueInput {
  readonly id: string;
  readonly identifier: string;
  readonly title: string;
  readonly description?: string | null;
  readonly url: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly priority?: number | null;
  readonly creator?: LinearHistoryPersonInput | null;
  readonly assignee?: LinearHistoryPersonInput | null;
  readonly team: { readonly id: string; readonly key?: string | null };
  readonly state: {
    readonly name: string;
    readonly type?: string | null;
    readonly color?: string | null;
  };
  readonly labels?: { readonly nodes: ReadonlyArray<{ readonly name: string }> } | null;
  readonly comments: { readonly nodes: ReadonlyArray<LinearHistoryCommentInput> };
}

export const mapLinearIssueHistory = (issue: LinearHistoryIssueInput) => {
  const comments = Array.filter(issue.comments.nodes, (comment) => comment.body.trim().length > 0);
  const description = issue.description ?? "";

  return {
    provider: "linear",
    externalRef: linearIssueRef(issue.identifier),
    eventId: `backfill:${issue.updatedAt}`,
    action: "imported",
    title: issue.title,
    body: description,
    comments: Array.map(comments, (comment) =>
      connectorComment({
        author: connectorAuthor(comment.user),
        body: comment.body,
        bot: comment.botActor != null,
        botName: comment.botActor?.name,
        createdAt: comment.createdAt,
        id: comment.id,
      }),
    ),
    author: connectorAuthor(issue.creator),
    url: issue.url,
    createdAt: issue.createdAt,
    updatedAt: issue.updatedAt,
    reintersectLinks: extractReintersectLinks({
      origin: appUrl,
      shareOrigin: shareUrl,
      texts: [description, ...Array.map(comments, (comment) => comment.body)],
    }),
    bodyLinks: connectorBodyLinks([description]),
    linear: {
      issueId: issue.id,
      teamId: issue.team.id,
      identifier: issue.identifier,
      labels: Array.map(issue.labels?.nodes ?? [], ({ name }) => name),
      ...optionalField("state", issue.state.name),
      ...optionalField("stateType", issue.state.type),
      ...optionalField("stateColor", linearStateColor(issue.state.color)),
      ...optionalField("teamKey", issue.team.key),
      ...optionalField("priority", issue.priority),
      ...optionalField("assigneeName", issue.assignee?.name),
    },
  } satisfies ConnectorMemoryEvent;
};
