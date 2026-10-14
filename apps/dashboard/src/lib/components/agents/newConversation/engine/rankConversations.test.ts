import type { UnfinishedConversationRow, UnfinishedRepository } from "./types.ts";
import { Duration } from "effect";
import { describe, expect, it } from "vitest";
import { dismissConversation, EMPTY_STARTER_MEMORY } from "./memory.ts";
import {
  CONTINUITY_ROW_CAP,
  CONTINUITY_WINDOW,
  isOpenPullRequestState,
  rankUnfinishedConversations,
} from "./rankConversations.ts";

const NOW = Duration.toMillis(Duration.days(100));
const HOUR = Duration.toMillis(Duration.hours(1));
const NO_FAVOURITES: ReadonlySet<string> = new Set();

const repository = (overrides: Partial<UnfinishedRepository> = {}): UnfinishedRepository => ({
  owner: "acme",
  name: "api",
  branchName: "feature/x",
  pullRequestNumber: null,
  pullRequestUrl: null,
  pullRequestState: null,
  ...overrides,
});

const pullRequestRepository = (state: string, number = 42) =>
  repository({
    pullRequestNumber: number,
    pullRequestState: state,
    pullRequestUrl: `https://gh/${number}`,
  });

const row = (overrides: Partial<UnfinishedConversationRow> = {}): UnfinishedConversationRow => ({
  id: "conv",
  title: "Conversation",
  lastMessageAt: NOW - HOUR,
  lastParticipatedAt: NOW - HOUR,
  hasError: false,
  isRunning: false,
  todos: null,
  hasUnreadReply: false,
  repositories: [],
  ...overrides,
});

const rank = (rows: ReadonlyArray<UnfinishedConversationRow>, favouriteIds = NO_FAVOURITES) =>
  rankUnfinishedConversations({ rows, favouriteIds, memory: EMPTY_STARTER_MEMORY, now: NOW });

const idsOf = (rows: ReadonlyArray<UnfinishedConversationRow>, favouriteIds = NO_FAVOURITES) =>
  rank(rows, favouriteIds).rows.map((entry) => entry.conversationId);

const qualifies = (conversation: UnfinishedConversationRow) =>
  rank([conversation]).rows.some((entry) => entry.reason !== "recent");

const pendingTodo = { id: "t1", title: "Write tests", status: "pending" };

describe("rankUnfinishedConversations", () => {
  it("pads a conversation with no continuity signal as a recent row", () => {
    expect(rank([row()]).rows).toMatchObject([{ conversationId: "conv", reason: "recent" }]);
    expect(qualifies(row())).toBe(false);
  });

  it("picks the strongest reason for one row", () => {
    const everything = row({
      isRunning: true,
      hasError: true,
      repositories: [pullRequestRepository("open")],
      todos: [pendingTodo],
    });
    const [ranked] = rank([everything]).rows;

    expect(ranked).toMatchObject({
      reason: "running",
      isRunning: true,
      hasError: true,
      openTodoCount: 1,
      nextTodo: "Write tests",
      pullRequest: { fullName: "acme/api", number: 42, url: "https://gh/42", state: "open" },
    });
  });

  it("treats a requested generation as running", () => {
    const [ranked] = rank([row({ isRunning: true })]).rows;

    expect(ranked).toMatchObject({ reason: "running", isRunning: true });
  });

  it("orders running, failed, unread reply, open pull request, then open todos", () => {
    const rows = [
      row({ id: "todos", todos: [pendingTodo] }),
      row({ id: "pr", repositories: [pullRequestRepository("draft")] }),
      row({ id: "unread", hasUnreadReply: true }),
      row({ id: "failed", hasError: true }),
      row({ id: "running", isRunning: true }),
    ];

    expect(idsOf(rows)).toEqual(["running", "failed", "unread", "pr"]);
    expect(rank(rows).hasMore).toBe(true);
  });

  it("qualifies a conversation whose only signal is an unread reply", () => {
    const [ranked] = rank([row({ hasUnreadReply: true })]).rows;

    expect(ranked).toMatchObject({ reason: "unreadReply", hasUnreadReply: true });
  });

  it("puts favourites first inside a reason, then most recent participation", () => {
    const rows = [
      row({ id: "old", hasError: true, lastParticipatedAt: NOW - 3 * HOUR }),
      row({ id: "new", hasError: true, lastParticipatedAt: NOW - HOUR }),
      row({ id: "fav", hasError: true, lastParticipatedAt: NOW - 5 * HOUR }),
    ];

    expect(idsOf(rows)).toEqual(["new", "old", "fav"]);
    expect(idsOf(rows, new Set(["fav"]))).toEqual(["fav", "new", "old"]);
  });

  it("does not let a favourite jump a stronger reason", () => {
    const rows = [row({ id: "fav", todos: [pendingTodo] }), row({ id: "failed", hasError: true })];

    expect(idsOf(rows, new Set(["fav"]))).toEqual(["failed", "fav"]);
  });

  it("ignores conversations outside the continuity window", () => {
    const stale = NOW - Duration.toMillis(CONTINUITY_WINDOW) - 1;
    const rows = [
      row({ id: "stale", hasError: true, lastMessageAt: stale, lastParticipatedAt: stale }),
      row({ id: "fresh", hasError: true }),
    ];

    expect(idsOf(rows)).toEqual(["fresh"]);
  });

  it("caps the rows and reports whether more qualify", () => {
    const rows = Array.from({ length: CONTINUITY_ROW_CAP + 1 }, (_, index) =>
      row({ id: `c${index}`, hasError: true, lastParticipatedAt: NOW - index * HOUR }),
    );

    expect(rank(rows)).toMatchObject({ hasMore: true });
    expect(idsOf(rows)).toEqual(["c0", "c1", "c2", "c3"]);
    expect(rank(rows.slice(1)).hasMore).toBe(false);
  });

  it("pads the free slots with the most recently participated signal-free rows", () => {
    const rows = [
      row({ id: "signal", hasError: true, lastParticipatedAt: NOW - 6 * HOUR }),
      row({ id: "older", lastParticipatedAt: NOW - 4 * HOUR }),
      row({ id: "newer", lastParticipatedAt: NOW - 2 * HOUR }),
    ];
    const ranked = rank(rows);

    expect(ranked.rows.map((entry) => entry.conversationId)).toEqual(["signal", "newer", "older"]);
    expect(ranked.rows.map((entry) => entry.reason)).toEqual(["failed", "recent", "recent"]);
    expect(ranked.hasMore).toBe(false);
  });

  it("never pads past the cap and never reports more from padding alone", () => {
    const rows = Array.from({ length: CONTINUITY_ROW_CAP + 1 }, (_, index) =>
      row({ id: `r${index}`, lastParticipatedAt: NOW - index * HOUR }),
    );
    const ranked = rank(rows);

    expect(ranked.rows.map((entry) => entry.conversationId)).toEqual(["r0", "r1", "r2", "r3"]);
    expect(ranked.rows.every((entry) => entry.reason === "recent")).toBe(true);
    expect(ranked.hasMore).toBe(false);
  });

  it("leaves out padding once the cap is met by qualifying rows", () => {
    const qualifying = Array.from({ length: CONTINUITY_ROW_CAP }, (_, index) =>
      row({ id: `q${index}`, hasError: true, lastParticipatedAt: NOW - index * HOUR }),
    );
    const ranked = rank([...qualifying, row({ id: "idle", lastParticipatedAt: NOW })]);

    expect(ranked.rows.map((entry) => entry.conversationId)).toEqual(["q0", "q1", "q2", "q3"]);
    expect(ranked.hasMore).toBe(false);
  });

  it("skips a dismissed conversation when padding", () => {
    const dismissed = row({ id: "dismissed", lastParticipatedAt: NOW });
    const memory = dismissConversation({
      memory: EMPTY_STARTER_MEMORY,
      conversationId: "dismissed",
      lastMessageAt: dismissed.lastMessageAt,
      now: NOW,
    });
    const padded = rankUnfinishedConversations({
      rows: [dismissed, row({ id: "kept", lastParticipatedAt: NOW - 3 * HOUR })],
      favouriteIds: NO_FAVOURITES,
      memory,
      now: NOW,
    });

    expect(padded.rows.map((entry) => entry.conversationId)).toEqual(["kept"]);
    expect(padded.rows.map((entry) => entry.reason)).toEqual(["recent"]);
  });

  it("hides a dismissed conversation until it has a newer message", () => {
    const conversation = row({ id: "conv", hasError: true });
    const memory = dismissConversation({
      memory: EMPTY_STARTER_MEMORY,
      conversationId: "conv",
      lastMessageAt: conversation.lastMessageAt,
      now: NOW,
    });
    const hidden = rankUnfinishedConversations({
      rows: [conversation],
      favouriteIds: NO_FAVOURITES,
      memory,
      now: NOW,
    });
    const resurfaced = rankUnfinishedConversations({
      rows: [{ ...conversation, lastMessageAt: NOW }],
      favouriteIds: NO_FAVOURITES,
      memory,
      now: NOW,
    });

    expect(hidden.rows).toEqual([]);
    expect(resurfaced.rows.map((entry) => entry.conversationId)).toEqual(["conv"]);
  });

  it("only counts draft and open pull requests", () => {
    expect(qualifies(row({ repositories: [pullRequestRepository("merged")] }))).toBe(false);
    expect(qualifies(row({ repositories: [pullRequestRepository("closed")] }))).toBe(false);
    expect(qualifies(row({ repositories: [repository({ pullRequestState: "open" })] }))).toBe(
      false,
    );

    const [draft] = rank([row({ repositories: [pullRequestRepository("draft", 7)] })]).rows;
    expect(draft).toMatchObject({
      reason: "openPullRequest",
      pullRequest: { number: 7, state: "draft" },
    });
  });

  it("uses the first open pull request across repositories", () => {
    const repositories = [
      pullRequestRepository("merged", 1),
      repository({ name: "web", pullRequestNumber: 2, pullRequestState: "open" }),
      pullRequestRepository("open", 3),
    ];
    const [ranked] = rank([row({ repositories })]).rows;

    expect(ranked?.pullRequest).toEqual({
      fullName: "acme/web",
      number: 2,
      url: null,
      state: "open",
    });
  });

  it("surfaces the in-progress todo before any pending one", () => {
    const todos = [
      { id: "a", title: "Done", status: "completed" },
      { id: "b", title: "Queued", status: "pending" },
      { id: "c", title: "Busy", status: "in_progress" },
    ];
    const [ranked] = rank([row({ todos })]).rows;

    expect(ranked).toMatchObject({ reason: "openTodos", nextTodo: "Busy", openTodoCount: 2 });
  });

  it("treats completed-only or malformed todos as no signal", () => {
    expect(qualifies(row({ todos: [{ id: "a", title: "Done", status: "completed" }] }))).toBe(
      false,
    );
    expect(qualifies(row({ todos: "not todos" }))).toBe(false);
  });

  it("falls back to New chat for untitled conversations", () => {
    const [ranked] = rank([row({ title: null, hasError: true })]).rows;

    expect(ranked?.title).toBe("New chat");
  });
});

describe("isOpenPullRequestState", () => {
  it("accepts the worker's draft and open states only", () => {
    expect(isOpenPullRequestState("draft")).toBe(true);
    expect(isOpenPullRequestState("open")).toBe(true);
    expect(isOpenPullRequestState("closed")).toBe(false);
    expect(isOpenPullRequestState("merged")).toBe(false);
    expect(isOpenPullRequestState(null)).toBe(false);
  });
});
