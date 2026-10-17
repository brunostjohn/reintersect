import type { ContinuityRow } from "./engine";
import { Duration } from "effect";
import { describe, expect, it } from "vitest";
import { continuityReason, pullRequestBadgeLabel } from "./continuityReason";

const NOW = Duration.toMillis(Duration.days(100));
const MINUTE = Duration.toMillis(Duration.minutes(1));
const HOUR = Duration.toMillis(Duration.hours(1));
const DAY = Duration.toMillis(Duration.days(1));

const row = (overrides: Partial<ContinuityRow> = {}): ContinuityRow => ({
  conversationId: "conv",
  title: "Conversation",
  reason: "recent",
  lastMessageAt: NOW - HOUR,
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

const line = (overrides: Partial<ContinuityRow>) =>
  continuityReason({ row: row(overrides), waiting: false, now: NOW });

describe("continuityReason", () => {
  it("says a conversation waits for approval ahead of working", () => {
    expect(
      continuityReason({
        row: row({ reason: "running", isRunning: true, pullRequest: openPullRequest }),
        waiting: true,
        now: NOW,
      }),
    ).toEqual({ label: "Waiting for approval", mono: "acme/api #42", shimmer: false });
  });

  it("shimmers a running conversation", () => {
    expect(line({ reason: "running", isRunning: true })).toEqual({
      label: "Working now",
      mono: null,
      shimmer: true,
    });
  });

  it("names a failed response and keeps the pull request reference", () => {
    expect(line({ reason: "failed", hasError: true, pullRequest: openPullRequest })).toEqual({
      label: "Last reply failed",
      mono: "acme/api #42",
      shimmer: false,
    });
  });

  it("says an unread reply arrived while the member was away", () => {
    expect(line({ reason: "unreadReply", hasUnreadReply: true })).toEqual({
      label: "Replied while you were away",
      mono: null,
      shimmer: false,
    });
    expect(
      line({ reason: "unreadReply", hasUnreadReply: true, pullRequest: openPullRequest }).mono,
    ).toBe("acme/api #42");
  });

  it("shows only the reference for an open pull request without todos", () => {
    expect(line({ reason: "openPullRequest", pullRequest: openPullRequest })).toEqual({
      label: null,
      mono: "acme/api #42",
      shimmer: false,
    });
  });

  it("prefers the next todo over the open todo count", () => {
    expect(line({ reason: "openTodos", nextTodo: "Write tests", openTodoCount: 3 }).label).toBe(
      "Next · Write tests",
    );
    expect(line({ reason: "openTodos", openTodoCount: 1 }).label).toBe("1 todo left");
    expect(line({ reason: "openTodos", openTodoCount: 3 }).label).toBe("3 todos left");
  });

  it("dates a recent conversation with a relative time", () => {
    expect(line({ lastMessageAt: NOW - 5 * MINUTE }).label).toBe("Last active 5 minutes ago");
    expect(line({ lastMessageAt: NOW - 2 * HOUR }).label).toBe("Last active 2 hours ago");
    expect(line({ lastMessageAt: NOW - 30 * HOUR }).label).toBe("Last active yesterday");
    expect(line({ lastMessageAt: NOW - 3 * DAY }).label).toBe("Last active 3 days ago");
    expect(line({ lastMessageAt: NOW - 9 * DAY }).label).toBe("Last active last week");
    expect(line({ lastMessageAt: NOW - 1000 }).label).toBe("Last active now");
  });

  it("never shimmers or annotates a recent conversation", () => {
    expect(line({ lastMessageAt: NOW + HOUR })).toEqual({
      label: "Last active now",
      mono: null,
      shimmer: false,
    });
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
