import type { ChatReplyHint as Hint } from "$lib/components/circleChat/types";
import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dismissedReplyHintsStorageKey } from "$lib/components/teams/postView/hints/dismissedReplyHints.svelte";
import ChatReplyHint from "./ChatReplyHint.svelte";

const USER_ID = "chat-hint-user";
const POST_ID = "post-digest";
const ANSWER = "Four hours, so the morning digest catches everything sent overnight.";
const HINT: Hint = {
  id: "hint-digest",
  answer: ANSWER,
  citations: [
    {
      kind: "decision",
      decisionId: "decision-digest",
      postId: POST_ID,
      teamSlug: "launch",
      title: "Digest windows are four hours",
      permalink: "https://app.reintersect.com/circles/launch/conversation/post-digest",
    },
    {
      kind: "memory",
      memoryId: "memory-call",
      memoryKind: "work_state",
      text: "Mira owns the digest settings.",
      recordedOn: Date.UTC(2026, 9, 14),
      sourceLabel: "Call · Pricing sync · 14:02",
      permalink:
        "https://app.reintersect.com/circles/launch/conversation/post-digest/call/call-pricing/summary?source=citation&segment=31",
    },
    {
      kind: "memory",
      memoryId: "memory-unlinked",
      memoryKind: "work_state",
      text: "The digest settings belong to Mira.",
      recordedOn: Date.UTC(2026, 9, 14),
      sourceLabel: null,
      permalink: null,
    },
  ],
  messages: new Map(),
};

const capture = vi.hoisted(() => vi.fn());
const measurement = vi.hoisted(() => ({ clamped: false }));

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));
vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ context: { userId: USER_ID } }),
}));

const renderHint = (messageId: string, surface: "chat" | "pane" = "chat") =>
  render(ChatReplyHint, {
    hint: HINT,
    messageId,
    filing: { kind: "explicit", conversationId: POST_ID },
    surface,
    live: true,
  });

beforeEach(() => {
  capture.mockClear();
  localStorage.clear();
  measurement.clamped = false;
  vi.stubGlobal(
    "ResizeObserver",
    class TestResizeObserver {
      constructor(readonly callback: ResizeObserverCallback) {}
      observe(node: Element) {
        Object.defineProperties(node, {
          scrollHeight: { configurable: true, value: measurement.clamped ? 80 : 40 },
          clientHeight: { configurable: true, value: 40 },
        });
        this.callback([], this);
      }
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ChatReplyHint", () => {
  it.each(["chat", "pane"] as const)("uses the shared hook in the %s surface", (surface) => {
    const { container } = renderHint(`hook-${surface}`, surface);
    const region = screen.getByRole("region", { name: m.circle_chat_machine_hint_label() });

    expect(region.querySelector("[data-annotation-hook]")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(screen.getByText(ANSWER).isConnected).toBe(true);
    expect(container.querySelector("[data-chat-hint-toggle]")).toBeNull();
    expect(
      region.querySelector(`#chat-hint-${surface}-hook-${surface}`)?.classList.contains("sr-only"),
    ).toBe(true);
  });

  it("keeps decision and call permalinks and unlinked sources without inventing a link", async () => {
    renderHint("source-links");
    const decision = screen.getByRole("link", { name: "Digest windows are four hours" });
    const call = screen.getByRole("link", { name: "Call · Pricing sync · 14:02" });

    expect(decision.getAttribute("href")).toBe(HINT.citations[0]?.permalink);
    expect(call.getAttribute("href")).toBe(HINT.citations[1]?.permalink);
    expect(call.querySelector(".lucide-phone")).not.toBeNull();
    expect(screen.getByText("The digest settings belong to Mira.").closest("a")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(2);

    await fireEvent.click(decision);
    expect(capture).toHaveBeenCalledWith("post_hint_clicked", {
      post_id: POST_ID,
      reply_id: "source-links",
      kind: "decision",
      hint_surface: "chat",
    });
    await fireEvent.click(call);
    expect(capture).toHaveBeenCalledWith("post_hint_clicked", {
      post_id: POST_ID,
      reply_id: "source-links",
      kind: "memory",
      hint_surface: "chat",
    });
  });

  it("fills the hint container with its source rows instead of shrink-wrapping them", () => {
    renderHint("full-width-sources");
    const region = screen.getByRole("region", { name: m.circle_chat_machine_hint_label() });
    const sources = screen.getByRole("list", { name: m.circle_chat_machine_hint_sources() });

    expect(region.classList.contains("w-full")).toBe(true);
    expect(region.classList.contains("max-w-full")).toBe(true);
    expect(sources.classList.contains("w-full")).toBe(true);
    for (const source of screen.getAllByRole("listitem")) {
      expect(source.classList.contains("w-full")).toBe(true);
      expect(source.firstElementChild?.classList.contains("w-full")).toBe(true);
    }
  });

  it("expands and collapses a long answer without dropping its sources", async () => {
    measurement.clamped = true;
    renderHint("long-answer");
    const toggle = await screen.findByRole("button", { name: "Show more" });
    const answer = screen.getByText(ANSWER);

    expect(toggle.getAttribute("aria-controls")).toBe(answer.id);
    expect(answer.classList.contains("line-clamp-2")).toBe(true);
    await fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(answer.classList.contains("line-clamp-2")).toBe(false);
    expect(screen.getAllByRole("link")).toHaveLength(2);
    await fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(answer.classList.contains("line-clamp-2")).toBe(true);
  });

  it("persists dismissal across the chat and conversation pane", async () => {
    renderHint("dismiss-both");
    await fireEvent.click(screen.getByRole("button", { name: "Dismiss hint" }));

    expect(screen.queryByRole("region")).toBeNull();
    expect(localStorage.getItem(dismissedReplyHintsStorageKey(USER_ID))).toContain("dismiss-both");
    expect(capture).toHaveBeenCalledWith("post_hint_dismissed", {
      post_id: POST_ID,
      reply_id: "dismiss-both",
      hint_surface: "chat",
    });

    cleanup();
    renderHint("dismiss-both", "pane");
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("does not capture a shown event until the row is live, then captures once per surface", async () => {
    const { rerender } = render(ChatReplyHint, {
      hint: HINT,
      messageId: "shown-once",
      filing: { kind: "pending" },
      surface: "chat",
      live: false,
    });

    expect(capture).not.toHaveBeenCalled();
    await rerender({ live: true });
    expect(capture).toHaveBeenCalledExactlyOnceWith("post_hint_shown", {
      post_id: null,
      reply_id: "shown-once",
      citation_count: 3,
      hint_surface: "chat",
    });

    cleanup();
    renderHint("shown-once");
    expect(capture).toHaveBeenCalledTimes(1);
    cleanup();
    renderHint("shown-once", "pane");
    expect(capture).toHaveBeenCalledTimes(2);
  });

  it("can render an answer without a sources list", () => {
    render(ChatReplyHint, {
      hint: { ...HINT, citations: [] },
      messageId: "no-citations",
      filing: { kind: "pending" },
      surface: "chat",
      live: true,
    });

    expect(screen.getByText(ANSWER).isConnected).toBe(true);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
