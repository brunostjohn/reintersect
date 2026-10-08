/// <reference types="jest" />

import type { ContinuityRow } from "./types";
import { continuityReason, pullRequestBadgeLabel } from "./continuityReason";

const row = (overrides: Partial<ContinuityRow> = {}): ContinuityRow => ({
  conversationId: "conv",
  title: "Conversation",
  reason: "recent",
  lastMessageAt: 0,
  isRunning: false,
  hasError: false,
  hasUnreadReply: false,
  pullRequest: null,
  nextTodo: null,
  openTodoCount: 0,
  isFavourite: false,
  ...overrides,
});

const openPullRequest = {
  fullName: "acme/api",
  number: 42,
  url: "https://gh/42",
  state: "open",
} as const;

const NOW = Date.UTC(2026, 9, 7, 12);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const line = (overrides: Partial<ContinuityRow>) =>
  continuityReason({ row: row(overrides), now: NOW });

describe("continuityReason", () => {
  it("marks a running conversation as live", () => {
    expect(line({ reason: "running", isRunning: true })).toEqual({
      label: "Working now",
      mono: null,
      live: true,
    });
  });

  it("names a failed response and keeps the pull request reference", () => {
    expect(line({ reason: "failed", hasError: true, pullRequest: openPullRequest })).toEqual({
      label: "Last reply failed",
      mono: "acme/api #42",
      live: false,
    });
  });

  it("says an unread reply arrived while the member was away", () => {
    expect(line({ reason: "unreadReply", hasUnreadReply: true }).label).toBe(
      "Replied while you were away",
    );
  });

  it("shows only the reference for an open pull request without todos", () => {
    expect(line({ reason: "openPullRequest", pullRequest: openPullRequest })).toEqual({
      label: null,
      mono: "acme/api #42",
      live: false,
    });
  });

  it("prefers the next todo over the open todo count", () => {
    expect(line({ reason: "openTodos", nextTodo: "Write tests", openTodoCount: 3 }).label).toBe(
      "Next · Write tests",
    );
    expect(line({ reason: "openTodos", openTodoCount: 3 }).label).toBe("3 todos left");
  });

  it("says when a recent conversation was last active", () => {
    const lastActive = (age: number) => line({ lastMessageAt: NOW - age }).label;

    expect(line({ lastMessageAt: NOW - 3 * HOUR })).toEqual({
      label: "Last active 3 hours ago",
      mono: null,
      live: false,
    });
    expect(lastActive(20 * 1000)).toBe("Last active now");
    expect(lastActive(MINUTE)).toBe("Last active 1 minute ago");
    expect(lastActive(HOUR + 59 * MINUTE)).toBe("Last active 1 hour ago");
    expect(lastActive(30 * HOUR)).toBe("Last active yesterday");
    expect(lastActive(3 * DAY)).toBe("Last active 3 days ago");
    expect(lastActive(8 * DAY)).toBe("Last active last week");
    expect(lastActive(14 * DAY)).toBe("Last active 2 weeks ago");
  });
});

describe("pullRequestBadgeLabel", () => {
  it("labels draft and open pull requests only", () => {
    expect(pullRequestBadgeLabel(row())).toBeNull();
    expect(pullRequestBadgeLabel(row({ pullRequest: openPullRequest }))).toBe("Open PR");
    expect(
      pullRequestBadgeLabel(row({ pullRequest: { ...openPullRequest, state: "draft" } })),
    ).toBe("Draft PR");
  });
});
