import type { ConnectorMemoryEvent } from "@reintersect/effect/schema";

export const githubPullRequestDetails = {
  repositoryId: "123456789",
  repositoryFullName: "reintersect/reintersect",
  number: 12,
};

export const linearIssueDetails = {
  issueId: "issue-1",
  teamId: "linear-team-platform",
};

export const githubPullRequestEvent: ConnectorMemoryEvent = {
  provider: "github",
  externalRef: "github:pr:reintersect/reintersect#12",
  eventId: "merged",
  action: "merged",
  title: "Cap the memory window",
  body: "The extraction window now stops at 60000 characters.",
  comments: [],
  author: { login: "brunostjohn" },
  url: "https://github.com/reintersect/reintersect/pull/12",
  createdAt: "2026-09-16T10:00:00.000Z",
  updatedAt: "2026-09-16T13:00:00.000Z",
  reintersectLinks: [],
  github: githubPullRequestDetails,
};

export const linearIssueEvent: ConnectorMemoryEvent = {
  provider: "linear",
  externalRef: "linear:issue:ABC-123",
  eventId: "created",
  action: "created",
  title: "Link Linear teams to circles",
  body: "One Linear team maps onto one circle.",
  comments: [],
  author: { email: "nobody@example.test" },
  url: "https://linear.app/reintersect/issue/ABC-123/link-linear-teams",
  createdAt: "2026-09-16T10:00:00.000Z",
  updatedAt: "2026-09-16T10:00:00.000Z",
  reintersectLinks: [],
  linear: linearIssueDetails,
};
