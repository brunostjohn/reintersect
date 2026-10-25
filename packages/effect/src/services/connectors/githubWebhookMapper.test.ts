import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { appUrl } from "#utils/appUrl";
import { githubInstallationId, mapGithubConnectorEvent } from "./githubWebhookMapper";

const repository = { id: 8814, full_name: "reintersect/reintersect" };

const decisionLink = `${appUrl}/circles/product/conversation/post-1`;
const reviewLink = `${appUrl}/circles/design/conversation/post-2`;

const pullRequest = {
  number: 12,
  title: "Add connector memories",
  body: "Reads pull requests into memory.",
  html_url: "https://github.com/reintersect/reintersect/pull/12",
  created_at: "2026-09-16T10:00:00Z",
  updated_at: "2026-09-17T10:05:00Z",
  merged: false,
  draft: true,
  base: { ref: "dev" },
  head: { ref: "connector-memories" },
  user: { login: "brunostjohn", avatar_url: "https://avatars.githubusercontent.com/u/1" },
};

const comment = {
  id: 555,
  body: "Blocked on the schema change.",
  created_at: "2026-09-17T13:00:00Z",
  updated_at: "2026-09-17T13:00:00Z",
  user: { login: "fabia" },
};

const { draft: _draft, base: _base, head: _head, ...issueFields } = pullRequest;

const pullRequestIssue = { ...issueFields, pull_request: { html_url: pullRequest.html_url } };

describe("mapGithubConnectorEvent", () => {
  it("maps an opened pull request", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request",
        payload: { action: "opened", pull_request: pullRequest, repository },
      }),
    );

    expect(mapped.externalRef).toBe("github:pr:reintersect/reintersect#12");
    expect(mapped.eventId).toBe("opened");
    expect(mapped.action).toBe("opened");
    expect(mapped.title).toBe("Add connector memories");
    expect(mapped.body).toBe("Reads pull requests into memory.");
    expect(mapped.author).toStrictEqual({
      login: "brunostjohn",
      avatarUrl: "https://avatars.githubusercontent.com/u/1",
    });
    expect(mapped.bot).toBeUndefined();
    expect(mapped.reintersectLinks).toStrictEqual([]);
    expect(mapped.github).toStrictEqual({
      repositoryId: "8814",
      repositoryFullName: "reintersect/reintersect",
      number: 12,
      draft: true,
      merged: false,
      baseRef: "dev",
      headRef: "connector-memories",
    });
  });

  it("maps an edited pull request as an update keyed by its updated_at", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request",
        payload: { action: "edited", pull_request: pullRequest, repository },
      }),
    );

    expect(mapped.action).toBe("updated");
    expect(mapped.eventId).toBe(`edited:${pullRequest.updated_at}`);
    expect(mapped.title).toBe(pullRequest.title);
    expect(mapped.comments).toStrictEqual([]);
  });

  it("carries only the lines a person added to the description as the edit's text", () => {
    const body = "Reads pull requests into memory.\r\n\r\nSkips descriptions an app wrote.";
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request",
        payload: {
          action: "edited",
          changes: { body: { from: pullRequest.body } },
          pull_request: { ...pullRequest, body },
          repository,
          sender: { login: "fabia", type: "User" },
        },
      }),
    );

    expect(mapped.eventId).toBe(`edited:${pullRequest.updated_at}`);
    expect(mapped.body).toBe(body);
    expect(mapped.comments).toStrictEqual([
      {
        author: { login: "fabia" },
        body: "Skips descriptions an app wrote.",
        createdAt: pullRequest.updated_at,
        id: `edit:${pullRequest.updated_at}`,
      },
    ]);
  });

  it("marks a description edit a bot or app made as a bot comment", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request",
        payload: {
          action: "edited",
          changes: { body: { from: pullRequest.body } },
          pull_request: { ...pullRequest, body: `${pullRequest.body}\nStack: #13, #14` },
          repository,
          sender: { login: "graphite-app[bot]", type: "Bot" },
        },
      }),
    );

    expect(mapped.comments).toStrictEqual([
      {
        author: { login: "graphite-app[bot]" },
        body: "Stack: #13, #14",
        createdAt: pullRequest.updated_at,
        id: `edit:${pullRequest.updated_at}`,
        bot: true,
        botName: "graphite-app[bot]",
      },
    ]);
  });

  it("carries no text for an edit that changed only the title", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request",
        payload: {
          action: "edited",
          changes: { title: { from: "Add memories" } },
          pull_request: pullRequest,
          repository,
          sender: { login: "fabia", type: "User" },
        },
      }),
    );

    expect(mapped.action).toBe("updated");
    expect(mapped.comments).toStrictEqual([]);
  });

  it("carries no text for an edit that only removed or reordered lines", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request",
        payload: {
          action: "edited",
          changes: { body: { from: "First line.\nSecond line.\n  Third line." } },
          pull_request: { ...pullRequest, body: "Third line.\n\nFirst line." },
          repository,
          sender: { login: "fabia", type: "User" },
        },
      }),
    );

    expect(mapped.comments).toStrictEqual([]);
  });

  it("marks every event on a pull request a GitHub App opened", () => {
    const appPullRequest = { ...pullRequest, user: { login: "reintersect[bot]", type: "Bot" } };
    const opened = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request",
        payload: { action: "opened", pull_request: appPullRequest, repository },
      }),
    );
    const merged = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request",
        payload: {
          action: "closed",
          pull_request: { ...appPullRequest, merged: true },
          repository,
        },
      }),
    );
    const edited = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request",
        payload: {
          action: "edited",
          changes: { body: { from: pullRequest.body } },
          pull_request: { ...appPullRequest, body: `${pullRequest.body}\nAlso reads edits.` },
          repository,
          sender: { login: "fabia", type: "User" },
        },
      }),
    );
    const reviewed = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request_review",
        payload: {
          action: "submitted",
          review: {
            id: 104,
            body: "Ship it once the copy lands.",
            state: "approved",
            submitted_at: "2026-09-17T12:30:00Z",
            user: { login: "fabia" },
          },
          pull_request: appPullRequest,
          repository,
        },
      }),
    );
    const commented = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "issue_comment",
        payload: {
          action: "created",
          comment,
          issue: { ...pullRequestIssue, user: appPullRequest.user },
          repository,
        },
      }),
    );

    expect(opened.bot).toBe(true);
    expect(merged.bot).toBe(true);
    expect(edited.bot).toBe(true);
    expect(edited.comments[0]?.bot).toBeUndefined();
    expect(reviewed.bot).toBe(true);
    expect(reviewed.comments[0]?.bot).toBeUndefined();
    expect(commented.bot).toBe(true);
    expect(commented.comments[0]?.bot).toBeUndefined();
  });

  it("keeps a pull request a person whose login ends in Bot opened free of the app marker", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request",
        payload: {
          action: "opened",
          pull_request: { ...pullRequest, user: { login: "Heal-Bot", type: "User" } },
          repository,
        },
      }),
    );

    expect(mapped.bot).toBeUndefined();
  });

  it("maps a merged pull request", () => {
    const merged = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request",
        payload: {
          action: "closed",
          pull_request: { ...pullRequest, merged: true },
          repository,
        },
      }),
    );

    expect(merged.eventId).toBe("merged");
    expect(merged.action).toBe("merged");
  });

  it("maps a closed pull request that never merged", () => {
    const closed = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request",
        payload: { action: "closed", pull_request: pullRequest, repository },
      }),
    );

    expect(closed.eventId).toBe("closed");
    expect(closed.action).toBe("closed");
  });

  it("maps a submitted review into a comment on the pull request", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request_review",
        payload: {
          action: "submitted",
          review: {
            id: 99,
            body: "Split the mapper out.",
            state: "changes_requested",
            submitted_at: "2026-09-17T11:00:00Z",
            user: { login: "fabia" },
          },
          pull_request: pullRequest,
          repository,
        },
      }),
    );

    expect(mapped.eventId).toBe("review:99");
    expect(mapped.action).toBe("review_submitted");
    expect(mapped.comments).toStrictEqual([
      {
        author: { login: "fabia" },
        body: "Split the mapper out.",
        createdAt: "2026-09-17T11:00:00Z",
        id: "99",
      },
    ]);
  });

  it("carries no text of its own for a review the reviewer left no words on", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request_review",
        payload: {
          action: "submitted",
          review: {
            id: 100,
            body: "  ",
            state: "approved",
            submitted_at: "2026-09-17T11:30:00Z",
            user: { login: "fabia" },
          },
          pull_request: pullRequest,
          repository,
        },
      }),
    );

    expect(mapped.eventId).toBe("review:100");
    expect(mapped.action).toBe("review_submitted");
    expect(mapped.comments).toStrictEqual([]);
  });

  it("marks a review a bot account submitted as a bot review", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request_review",
        payload: {
          action: "submitted",
          review: {
            id: 102,
            body: "Found two potential issues.",
            state: "commented",
            submitted_at: "2026-09-17T11:45:00Z",
            user: { login: "sentry[bot]", type: "Bot" },
          },
          pull_request: pullRequest,
          repository,
        },
      }),
    );

    expect(mapped.comments[0]).toMatchObject({ bot: true, botName: "sentry[bot]", id: "102" });
  });

  it("keeps a person whose login ends in Bot free of bot markers", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request_review",
        payload: {
          action: "submitted",
          review: {
            id: 103,
            body: "Move the retry into the adapter.",
            state: "changes_requested",
            submitted_at: "2026-09-17T11:50:00Z",
            user: { login: "Heal-Bot", type: "User" },
          },
          pull_request: pullRequest,
          repository,
        },
      }),
    );

    expect(mapped.comments[0]?.bot).toBeUndefined();
    expect(mapped.comments[0]?.botName).toBeUndefined();
  });

  it("collects the Reintersect links of the pull request body and the review body", () => {
    const linkedPullRequest = { ...pullRequest, body: `Settled in ${decisionLink}.` };
    const opened = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request",
        payload: { action: "opened", pull_request: linkedPullRequest, repository },
      }),
    );

    expect(opened.reintersectLinks).toStrictEqual([decisionLink]);

    const reviewed = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request_review",
        payload: {
          action: "submitted",
          review: {
            id: 101,
            body: `Same call as ${reviewLink}`,
            state: "commented",
            submitted_at: "2026-09-17T12:00:00Z",
            user: { login: "fabia" },
          },
          pull_request: linkedPullRequest,
          repository,
        },
      }),
    );

    expect(reviewed.reintersectLinks).toStrictEqual([decisionLink, reviewLink]);
  });

  it("maps a comment on the pull request conversation, dated when it was created", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "issue_comment",
        payload: {
          action: "created",
          comment: {
            ...comment,
            body: `Settled in ${decisionLink}`,
            updated_at: "2026-09-17T13:30:00Z",
          },
          issue: pullRequestIssue,
          repository,
        },
      }),
    );

    expect(mapped.externalRef).toBe("github:pr:reintersect/reintersect#12");
    expect(mapped.eventId).toBe("comment:555");
    expect(mapped.action).toBe("commented");
    expect(mapped.title).toBe("Add connector memories");
    expect(mapped.url).toBe("https://github.com/reintersect/reintersect/pull/12");
    expect(mapped.comments).toStrictEqual([
      {
        author: { login: "fabia" },
        body: `Settled in ${decisionLink}`,
        createdAt: "2026-09-17T13:00:00Z",
        id: "555",
        links: [decisionLink],
      },
    ]);
    expect(mapped.reintersectLinks).toStrictEqual([decisionLink]);
    expect(mapped.github).toStrictEqual({
      repositoryId: "8814",
      repositoryFullName: "reintersect/reintersect",
      number: 12,
      merged: false,
    });
  });

  it("reads only the lines an edit added to a comment under its own event id and date", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "issue_comment",
        payload: {
          action: "edited",
          changes: { body: { from: comment.body } },
          comment: {
            ...comment,
            body: `${comment.body}\nSettled in ${decisionLink}`,
            updated_at: "2026-09-17T14:00:00Z",
          },
          issue: pullRequestIssue,
          repository,
        },
      }),
    );

    expect(mapped.eventId).toBe("comment:555:edited:2026-09-17T14:00:00Z");
    expect(mapped.action).toBe("commented");
    expect(mapped.comments).toStrictEqual([
      {
        author: { login: "fabia" },
        body: `Settled in ${decisionLink}`,
        createdAt: "2026-09-17T14:00:00Z",
        id: "555",
        links: [decisionLink],
      },
    ]);
    expect(mapped.reintersectLinks).toStrictEqual([decisionLink]);
  });

  it("carries no comment for a comment edit that added no text", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "issue_comment",
        payload: {
          action: "edited",
          changes: { body: { from: `${comment.body}\nSettled in ${decisionLink}` } },
          comment: { ...comment, updated_at: "2026-09-17T14:30:00Z" },
          issue: pullRequestIssue,
          repository,
        },
      }),
    );

    expect(mapped.eventId).toBe("comment:555:edited:2026-09-17T14:30:00Z");
    expect(mapped.comments).toStrictEqual([]);
    expect(mapped.reintersectLinks).toStrictEqual([]);
  });

  it("leaves a created inline review comment to arrive with its review", () => {
    expect(
      mapGithubConnectorEvent({
        event: "pull_request_review_comment",
        payload: {
          action: "created",
          comment: { ...comment, id: 556, body: "This line never reaches the mapper." },
          pull_request: pullRequest,
          repository,
        },
      }),
    ).toStrictEqual(Option.none());
  });

  it("maps an edited inline review comment onto its pull request", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "pull_request_review_comment",
        payload: {
          action: "edited",
          changes: { body: { from: "The first draft of this line." } },
          comment: {
            ...comment,
            id: 556,
            body: "This line never reaches the mapper.",
            updated_at: "2026-09-17T14:00:00Z",
          },
          pull_request: pullRequest,
          repository,
        },
      }),
    );

    expect(mapped.eventId).toBe("comment:556:edited:2026-09-17T14:00:00Z");
    expect(mapped.action).toBe("commented");
    expect(mapped.comments).toStrictEqual([
      {
        author: { login: "fabia" },
        body: "This line never reaches the mapper.",
        createdAt: "2026-09-17T14:00:00Z",
        id: "556",
      },
    ]);
  });

  it("ignores a comment on a plain issue and a comment that was deleted", () => {
    expect(
      mapGithubConnectorEvent({
        event: "issue_comment",
        payload: { action: "created", comment, issue: pullRequest, repository },
      }),
    ).toStrictEqual(Option.none());
    expect(
      mapGithubConnectorEvent({
        event: "issue_comment",
        payload: { action: "deleted", comment, issue: pullRequestIssue, repository },
      }),
    ).toStrictEqual(Option.none());
    expect(
      mapGithubConnectorEvent({
        event: "pull_request_review_comment",
        payload: { action: "deleted", comment, pull_request: pullRequest, repository },
      }),
    ).toStrictEqual(Option.none());
  });

  it("ignores events it does not read", () => {
    expect(mapGithubConnectorEvent({ event: "push", payload: { action: "opened" } })).toStrictEqual(
      Option.none(),
    );
    expect(
      mapGithubConnectorEvent({
        event: "pull_request",
        payload: { action: "labeled", pull_request: pullRequest, repository },
      }),
    ).toStrictEqual(Option.none());
    expect(mapGithubConnectorEvent({ event: "pull_request", payload: {} })).toStrictEqual(
      Option.none(),
    );
  });
});

describe("githubInstallationId", () => {
  it("reads the installation that delivered the webhook", () => {
    expect(githubInstallationId({ installation: { id: 4711 } })).toStrictEqual(Option.some("4711"));
    expect(githubInstallationId({})).toStrictEqual(Option.none());
  });
  it("marks a comment any Reintersect App stage wrote as a bot comment", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "issue_comment",
        payload: {
          action: "created",
          comment: {
            ...comment,
            body: `**Reintersect context**\n\n- Thread: [Settled](${decisionLink})`,
            user: { login: "reintersect[bot]", type: "Bot" },
            performed_via_github_app: { slug: "reintersect", name: "Reintersect" },
          },
          issue: pullRequestIssue,
          repository,
        },
      }),
    );

    expect(mapped.comments[0]).toMatchObject({
      bot: true,
      botName: "reintersect",
      id: "555",
      links: [decisionLink],
    });
    expect(mapped.bodyLinks).toStrictEqual([]);
  });

  it("leaves a human comment free of bot markers", () => {
    const mapped = Option.getOrThrow(
      mapGithubConnectorEvent({
        event: "issue_comment",
        payload: {
          action: "created",
          comment: { ...comment, body: `Settled in ${decisionLink}` },
          issue: pullRequestIssue,
          repository,
        },
      }),
    );

    expect(mapped.comments[0]?.bot).toBeUndefined();
    expect(mapped.comments[0]?.botName).toBeUndefined();
  });
});
