import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dismissedReplyHintsStorageKey } from "./dismissedReplyHints.svelte";
import ReplyHint from "./ReplyHint.svelte";

const POST_ID = "post-1";
const USER_ID = "user-1";
const ANSWER = "The launch note goes out the morning the pricing page ships.";

const DECISION_CITATION = {
  kind: "decision",
  decisionId: "decision-1",
  postId: "post-launch-sequence",
  teamSlug: "all-hands",
  title: "Send the launch note the morning the pricing page ships",
  permalink: "https://app.reintersect.com/circles/all-hands/conversation/post-launch-sequence",
};

const MEMORY_CITATION = {
  kind: "memory",
  memoryId: "memory-1",
  memoryKind: "commitment",
  text: "Austin owns the launch note and sends it once pricing is live.",
  recordedOn: Date.UTC(2026, 6, 1),
  sourceLabel: "Launch retro",
  permalink: "https://app.reintersect.com/circles/all-hands/conversation/post-launch-retro",
};

const CALL_MEMORY_CITATION = {
  kind: "memory",
  memoryId: "memory-call",
  memoryKind: "commitment",
  text: "Bruno sends the partner brief by tomorrow.",
  recordedOn: Date.UTC(2026, 6, 1),
  sourceLabel: "Call · Partner sync · 12:34",
  permalink:
    "https://app.reintersect.com/circles/all-hands/conversation/post-7/call/call-1/summary?source=citation&segment=12",
};

const capture = vi.hoisted(() => vi.fn());

const extras = vi.hoisted(() => ({ current: true }));

const query = vi.hoisted(() => ({
  current: undefined as unknown,
  loading: false,
  incompleteWithData: false,
  error: undefined as unknown,
  refetch: vi.fn(),
}));

const zeroQuery = vi.hoisted(() => ({ getter: undefined as (() => unknown) | undefined }));

vi.mock("@reintersect/zero", () => ({
  queries: { posts: { replyHint: vi.fn(() => ({ query: "replyHint" })) } },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ context: { memberId: "member-1", orgId: "org-1", userId: USER_ID } }),
  useZeroQuery: (getter: () => unknown) => {
    zeroQuery.getter = getter;

    return query;
  },
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));

vi.mock("$lib/hooks", () => ({ useMemoryExtrasFeature: () => extras }));

interface HintRowOverrides {
  readonly status?: string;
  readonly answer?: string;
  readonly citations?: unknown;
}

const hintRow = (replyId: string, overrides: HintRowOverrides = {}) => ({
  id: `hint-${replyId}`,
  organizationId: "org-1",
  postId: POST_ID,
  replyId,
  status: "answered",
  answer: ANSWER,
  citations: [],
  promptVersion: "search-answer-3",
  modelId: "openai/gpt-5.6-luna",
  createdAt: Date.UTC(2026, 6, 1),
  updatedAt: Date.UTC(2026, 6, 1),
  ...overrides,
});

const renderHint = (replyId: string) => render(ReplyHint, { postId: POST_ID, replyId });

beforeEach(() => {
  extras.current = true;
  query.current = undefined;
  query.error = undefined;
  zeroQuery.getter = undefined;
  capture.mockClear();
  localStorage.clear();
});

afterEach(cleanup);

describe("ReplyHint", () => {
  it("asks for nothing while the extras are off or the hint is unanswered", () => {
    query.current = hintRow("reply-status-none", { status: "none", answer: undefined });

    renderHint("reply-status-none");

    expect(screen.queryByRole("region", { name: "From memory" })).toBeNull();

    cleanup();
    query.current = hintRow("reply-status-failed", { status: "failed", answer: undefined });

    renderHint("reply-status-failed");

    expect(screen.queryByRole("region", { name: "From memory" })).toBeNull();

    cleanup();
    extras.current = false;

    renderHint("reply-flagged-off");

    expect(zeroQuery.getter?.()).toBeUndefined();
    expect(capture).not.toHaveBeenCalled();
  });

  it("asks for the hint as soon as the extras are on, without waiting for the row to settle", () => {
    renderHint("reply-fresh");

    expect(zeroQuery.getter?.()).toEqual({ query: "replyHint" });
  });

  it("renders nothing when the stored citations do not decode", () => {
    query.current = hintRow("reply-broken", { citations: [{ kind: "memory", text: 7 }] });

    renderHint("reply-broken");

    expect(screen.queryByRole("region", { name: "From memory" })).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });

  it("renders the answer, a decision row and a memory row with its source", () => {
    query.current = hintRow("reply-answered", {
      citations: [DECISION_CITATION, MEMORY_CITATION],
    });

    renderHint("reply-answered");

    expect(screen.getByRole("region", { name: "From memory" })).toBeTruthy();
    expect(screen.getByText(ANSWER)).toBeTruthy();
    expect(screen.getByText("Decision")).toBeTruthy();
    expect(screen.getByText("Launch retro")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Send the launch note/ }).getAttribute("href")).toBe(
      DECISION_CITATION.permalink,
    );
    expect(
      screen.getByRole("link", { name: /Austin owns the launch note/ }).getAttribute("href"),
    ).toBe(MEMORY_CITATION.permalink);
  });

  it("names the call behind a memory that came from one", () => {
    query.current = hintRow("reply-call", { citations: [CALL_MEMORY_CITATION, MEMORY_CITATION] });

    renderHint("reply-call");

    const callLink = screen.getByRole("link", { name: /Bruno sends the partner brief/ });

    expect(callLink.getAttribute("href")).toBe(CALL_MEMORY_CITATION.permalink);
    expect(callLink.querySelector(".lucide-phone")).not.toBeNull();
    expect(screen.getByText("Call · Partner sync · 12:34")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /Austin owns the launch note/ })
        .querySelector(".lucide-phone"),
    ).toBeNull();
  });

  it("captures one shown event per reply across re-renders", () => {
    query.current = hintRow("reply-shown", { citations: [DECISION_CITATION, MEMORY_CITATION] });

    renderHint("reply-shown");
    cleanup();
    renderHint("reply-shown");

    expect(capture).toHaveBeenCalledExactlyOnceWith("post_hint_shown", {
      post_id: POST_ID,
      reply_id: "reply-shown",
      citation_count: 2,
      hint_surface: "post",
    });
  });

  it("captures the kind of the citation a reader opens", async () => {
    query.current = hintRow("reply-clicked", { citations: [DECISION_CITATION] });

    renderHint("reply-clicked");
    await fireEvent.click(screen.getByRole("link", { name: /Send the launch note/ }));

    expect(capture).toHaveBeenCalledWith("post_hint_clicked", {
      post_id: POST_ID,
      reply_id: "reply-clicked",
      kind: "decision",
      hint_surface: "post",
    });
  });

  it("hides the hint for good once the reader dismisses it", async () => {
    query.current = hintRow("reply-dismissed", { citations: [DECISION_CITATION] });

    renderHint("reply-dismissed");
    await fireEvent.click(screen.getByRole("button", { name: "Dismiss hint" }));

    expect(screen.queryByRole("region", { name: "From memory" })).toBeNull();
    expect(capture).toHaveBeenCalledWith("post_hint_dismissed", {
      post_id: POST_ID,
      reply_id: "reply-dismissed",
      hint_surface: "post",
    });
    expect(localStorage.getItem(dismissedReplyHintsStorageKey(USER_ID))).toContain(
      "reply-dismissed",
    );

    cleanup();
    renderHint("reply-dismissed");

    expect(screen.queryByRole("region", { name: "From memory" })).toBeNull();
  });
});
