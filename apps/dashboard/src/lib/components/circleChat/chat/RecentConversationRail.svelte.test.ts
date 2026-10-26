import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SHEET_CARDS } from "$lib/components/circleChat/primitives/sheetStoryFixtures";
import RecentConversationRail from "./RecentConversationRailHarness.test.svelte";

beforeAll(() => {
  vi.spyOn(Element.prototype, "animate").mockImplementation(
    () =>
      ({
        cancel: () => undefined,
        currentTime: 0,
        effect: null,
        onfinish: null,
        playState: "finished",
      }) as Animation,
  );
  Object.defineProperty(Element.prototype, "getAnimations", {
    configurable: true,
    value: () => [],
  });
});

afterAll(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, "getAnimations");
});

afterEach(cleanup);

describe("recent conversation rail", () => {
  it("opens a conversation without navigating and keeps modified clicks native", async () => {
    const onopen = vi.fn();
    render(RecentConversationRail, { cards: SHEET_CARDS, onopen });
    const [link] = screen.getAllByRole("link");
    expect(link).toBeDefined();
    if (!link) return;

    await fireEvent.click(link);
    expect(onopen).toHaveBeenCalledExactlyOnceWith(SHEET_CARDS[0]?.postId);
    await fireEvent.click(link, { ctrlKey: true });
    expect(onopen).toHaveBeenCalledTimes(1);
  });

  it("expands across the rail area and opens from the preview card", async () => {
    const onopen = vi.fn();
    const { container } = render(RecentConversationRail, { cards: SHEET_CARDS, onopen });
    const rail = screen.getByRole("navigation");
    expect(rail.getAttribute("data-expanded")).toBe("false");
    await fireEvent.pointerEnter(rail);
    expect(rail.getAttribute("data-expanded")).toBe("true");
    const marker = container.querySelector("[data-recent-conversation]");
    if (!marker) throw new Error("Missing conversation marker");

    await fireEvent.pointerEnter(marker, { pointerType: "mouse" });
    await waitFor(() =>
      expect(document.querySelector("[data-recent-conversation-preview]")).not.toBeNull(),
    );
    const preview = document.querySelector("[data-recent-conversation-preview]");
    if (!preview) throw new Error("Missing conversation preview");

    await fireEvent.pointerLeave(rail, { relatedTarget: preview });
    expect(rail.getAttribute("data-expanded")).toBe("true");
    await fireEvent.click(preview);
    expect(onopen).toHaveBeenCalledExactlyOnceWith(SHEET_CARDS[0]?.postId);
    await fireEvent.click(preview, { ctrlKey: true });
    expect(onopen).toHaveBeenCalledTimes(1);
  });

  it("removes document pointer handlers after closing and unmounting previews", async () => {
    const warn = vi.spyOn(console, "warn");
    const { container, unmount } = render(RecentConversationRail, {
      cards: SHEET_CARDS,
      onopen: vi.fn(),
    });
    const rail = screen.getByRole("navigation");
    const markers = container.querySelectorAll("[data-recent-conversation]");
    for (const marker of markers) {
      await fireEvent.pointerEnter(rail);
      await fireEvent.pointerEnter(marker, { pointerType: "mouse" });
      await fireEvent.pointerLeave(rail, { relatedTarget: document.body });
    }
    unmount();
    vi.useFakeTimers();
    try {
      await fireEvent.pointerUp(document.body);
      await vi.runAllTimersAsync();
      expect(
        warn.mock.calls.filter((args) => args.some((arg) => String(arg).includes("derived_inert"))),
      ).toEqual([]);
    } finally {
      vi.useRealTimers();
      warn.mockRestore();
    }
  });

  it("tapers widths around the pointer and follows its vertical position", async () => {
    const { container } = render(RecentConversationRail, { cards: SHEET_CARDS, onopen: vi.fn() });
    const rail = screen.getByRole("navigation");
    const markers = [...container.querySelectorAll<HTMLElement>("[data-recent-conversation]")];
    const [first] = markers;
    if (!first) throw new Error("Missing marker");

    vi.spyOn(first, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 100, 40, 12));
    const widths = () =>
      markers.map((marker) => Number.parseFloat(marker.querySelector("span")?.style.width ?? "0"));
    await fireEvent.pointerEnter(rail, { clientY: 130 });
    expect(widths()[2]).toBe(28);
    expect(widths()[1]).toBeCloseTo(widths()[3] ?? 0);
    expect(widths()[0]).toBeLessThan(widths()[1] ?? 0);
    await fireEvent.pointerMove(rail, { clientY: 142 });
    expect(widths()[3]).toBe(28);
    expect(widths()[2]).toBeLessThan(28);
    await fireEvent.pointerLeave(rail);
    expect(widths().every((width) => width === 6)).toBe(true);
  });

  it("switches previews immediately and closes outside the rail and preview", async () => {
    const { container } = render(RecentConversationRail, { cards: SHEET_CARDS, onopen: vi.fn() });
    const rail = screen.getByRole("navigation");
    const [first, second] = container.querySelectorAll("[data-recent-conversation]");
    if (!(first && second)) throw new Error("Missing conversation markers");

    await fireEvent.pointerEnter(rail);
    await fireEvent.pointerEnter(first);
    expect(
      document
        .querySelector("[data-recent-conversation-preview]")
        ?.getAttribute("data-recent-conversation-preview"),
    ).toBe(SHEET_CARDS[0]?.postId);
    await fireEvent.pointerEnter(second);
    await waitFor(() =>
      expect(document.querySelectorAll("[data-recent-conversation-preview]")).toHaveLength(1),
    );
    expect(
      document
        .querySelector("[data-recent-conversation-preview]")
        ?.getAttribute("data-recent-conversation-preview"),
    ).toBe(SHEET_CARDS[1]?.postId);
    const surface = document.querySelector("[data-recent-conversation-surface]");
    if (!surface) throw new Error("Missing preview surface");

    await fireEvent.pointerLeave(rail, { relatedTarget: surface });
    expect(document.querySelector("[data-recent-conversation-preview]")).not.toBeNull();
    expect(
      [...container.querySelectorAll<HTMLElement>("[data-recent-conversation] > span")].every(
        (tick) => tick.style.width === "6px",
      ),
    ).toBe(true);
    await fireEvent.pointerLeave(surface, { relatedTarget: document.body });
    await waitFor(() =>
      expect(document.querySelector("[data-recent-conversation-preview]")).toBeNull(),
    );
    await fireEvent.pointerEnter(rail);
    await fireEvent.pointerEnter(first);
    await fireEvent.pointerLeave(rail, { relatedTarget: document.body });
    await waitFor(() =>
      expect(document.querySelector("[data-recent-conversation-preview]")).toBeNull(),
    );
  });

  it("holds ordering during hover, updates content, and removes deleted conversations", async () => {
    const onopen = vi.fn();
    const { rerender } = render(RecentConversationRail, { cards: SHEET_CARDS, onopen });
    const rail = screen.getByRole("navigation");
    const ids = () =>
      screen.getAllByRole("link").map((link) => link.getAttribute("data-recent-conversation"));
    const original = ids();
    await fireEvent.pointerEnter(rail);
    const reversed = SHEET_CARDS.toReversed();
    await rerender({ cards: reversed, onopen });
    expect(ids()).toEqual(original);
    await fireEvent.pointerLeave(rail);
    expect(ids()).toEqual(original.toReversed());
    await fireEvent.pointerEnter(rail);
    await rerender({ cards: reversed.slice(1), onopen });
    expect(ids()).not.toContain(reversed[0]?.postId);
  });

  it("releases an open preview when its conversation disappears", async () => {
    const onopen = vi.fn();
    const { container, rerender } = render(RecentConversationRail, { cards: SHEET_CARDS, onopen });
    const rail = screen.getByRole("navigation");
    const marker = container.querySelector("[data-recent-conversation]");
    if (!marker) throw new Error("Missing conversation marker");

    await fireEvent.pointerEnter(rail);
    await fireEvent.pointerEnter(marker, { pointerType: "mouse" });
    await waitFor(() =>
      expect(document.querySelector("[data-recent-conversation-preview]")).not.toBeNull(),
    );
    await fireEvent.pointerLeave(rail, {
      relatedTarget: document.querySelector("[data-recent-conversation-preview]"),
    });
    const cards = SHEET_CARDS.slice(1).toReversed();
    await rerender({ cards, onopen });
    expect(rail.getAttribute("data-expanded")).toBe("false");
    expect(screen.getAllByRole("link")[0]?.getAttribute("data-recent-conversation")).toBe(
      cards[0]?.postId,
    );
    await fireEvent.pointerEnter(rail);
    expect(screen.getAllByRole("link")[0]?.getAttribute("data-recent-conversation")).toBe(
      cards[0]?.postId,
    );
    await fireEvent.pointerLeave(rail);
    await rerender({ cards: SHEET_CARDS, onopen });
    expect(rail.getAttribute("data-expanded")).toBe("false");
  });

  it("holds ordering while keyboard focus remains inside the rail", async () => {
    const onopen = vi.fn();
    const { rerender } = render(RecentConversationRail, { cards: SHEET_CARDS, onopen });
    const [first] = screen.getAllByRole("link");
    if (!first) throw new Error("Missing conversation marker");

    await fireEvent.focusIn(first);
    await rerender({ cards: SHEET_CARDS.toReversed(), onopen });
    expect(screen.getAllByRole("link")[0]).toBe(first);
    await fireEvent.focusOut(first, { relatedTarget: document.body });
    await waitFor(() => expect(screen.getAllByRole("link").at(-1)).toBe(first));
  });

  it("offers a retry when the conversation query fails", async () => {
    const onretry = vi.fn();
    render(RecentConversationRail, { cards: [], state: "error", onopen: vi.fn(), onretry });
    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_retry() }));
    expect(onretry).toHaveBeenCalledOnce();
  });

  it("renders no navigation for an empty circle", () => {
    render(RecentConversationRail, { cards: [], state: "empty", onopen: vi.fn() });
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
