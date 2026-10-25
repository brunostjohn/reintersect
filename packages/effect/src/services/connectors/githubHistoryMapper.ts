import type { ConnectorMemoryEvent } from "#schema/connectorEvents";
import { Array } from "effect";
import { githubPullRequestRef } from "#schema/connectorEvents";
import { extractReintersectLinks } from "#schema/reintersectLinks";
import { appUrl, shareUrl } from "#utils/appUrl";
import { connectorAuthor, optionalField } from "./authors";
import { connectorBodyLinks, connectorComment } from "./comments";

const GITHUB_BOT_TYPE = "Bot";

export interface GithubHistoryUserInput {
  readonly login: string;
  readonly type?: string | null;
  readonly name?: string | null;
  readonly email?: string | null;
  readonly avatar_url?: string | null;
}

export interface GithubHistoryPullRequestInput {
  readonly number: number;
  readonly title: string;
  readonly body?: string | null;
  readonly html_url: string;
  readonly created_at: string;
  readonly updated_at: string;
  readonly merged_at: string | null;
  readonly draft?: boolean | null;
  readonly user?: GithubHistoryUserInput | null;
  readonly base: { readonly ref?: string; readonly repo: { readonly full_name: string } };
  readonly head?: { readonly ref?: string } | null;
}

export interface GithubHistoryReviewInput {
  readonly id?: number | string | null;
  readonly body?: string | null;
  readonly submitted_at?: string | null;
  readonly user?: GithubHistoryUserInput | null;
}

export interface GithubPullRequestHistoryOptions {
  readonly pullRequest: GithubHistoryPullRequestInput;
  readonly reviews: ReadonlyArray<GithubHistoryReviewInput>;
  readonly repositoryId: string;
}

export const mapGithubPullRequestHistory = ({
  pullRequest,
  reviews,
  repositoryId,
}: GithubPullRequestHistoryOptions) => {
  const comments = Array.filter(
    Array.map(reviews, (review) =>
      connectorComment({
        author: connectorAuthor(review.user),
        body: (review.body ?? "").trim(),
        bot: review.user?.type === GITHUB_BOT_TYPE,
        botName: review.user?.login,
        createdAt: review.submitted_at ?? pullRequest.updated_at,
        id: review.id?.toString(),
      }),
    ),
    (comment) => comment.body.length > 0,
  );
  const repositoryFullName = pullRequest.base.repo.full_name;
  const body = pullRequest.body ?? "";

  return {
    provider: "github",
    externalRef: githubPullRequestRef({ repositoryFullName, number: pullRequest.number }),
    eventId: `backfill:${pullRequest.merged_at ?? pullRequest.updated_at}`,
    action: "imported",
    title: pullRequest.title,
    body,
    comments,
    author: connectorAuthor(pullRequest.user),
    ...(pullRequest.user?.type === GITHUB_BOT_TYPE ? { bot: true } : {}),
    url: pullRequest.html_url,
    createdAt: pullRequest.created_at,
    updatedAt: pullRequest.updated_at,
    reintersectLinks: extractReintersectLinks({
      origin: appUrl,
      shareOrigin: shareUrl,
      texts: [body, ...Array.map(comments, (comment) => comment.body)],
    }),
    bodyLinks: connectorBodyLinks([body]),
    github: {
      repositoryId,
      repositoryFullName,
      number: pullRequest.number,
      merged: pullRequest.merged_at !== null,
      ...optionalField("draft", pullRequest.draft),
      ...optionalField("baseRef", pullRequest.base.ref),
      ...optionalField("headRef", pullRequest.head?.ref),
    },
  } satisfies ConnectorMemoryEvent;
};
