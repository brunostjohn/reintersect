import { fireEvent, render } from "@testing-library/svelte";
import { createRawSnippet, tick } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PREFETCH_INTENT_REST_MS } from "$lib/prefetches/usePrefetchIntent.svelte";
import NewConversationLink from "./NewConversationLink.svelte";

const { start, stop } = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn() }));

vi.mock("./useSuggestionSignals.svelte", async () => {
  const { onDestroy } = await import("svelte");

  return {
    useSuggestionSignals: () => {
      start();
      onDestroy(stop);
      return {};
    },
  };
});

const children = createRawSnippet(() => ({ render: () => "<span>New Agent</span>" }));

const hover = async (link: HTMLElement, pointerType = "mouse") => {
  await fireEvent.pointerEnter(link, { pointerType });
  await fireEvent.pointerMove(link, { pointerType, movementX: 3 });
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
  await tick();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  start.mockClear();
  stop.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

test("the sidebar link does not acquire suggestion data until hover or focus", async () => {
  const onclick = vi.fn((event: MouseEvent) => event.preventDefault());
  const view = render(NewConversationLink, { children, onclick, class: "sidebar-link" });
  await tick();
  const link = view.getByRole("link", { name: "New Agent" });

  expect(link.getAttribute("href")).toBe("/agents");
  expect(link.getAttribute("class")).toBe("sidebar-link");
  expect(start).not.toHaveBeenCalled();

  await fireEvent.pointerEnter(link, { pointerType: "mouse" });
  await fireEvent.pointerMove(link, { pointerType: "mouse", movementX: 3 });
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS - 1);
  await tick();
  expect(start).not.toHaveBeenCalled();

  vi.advanceTimersByTime(1);
  await tick();
  expect(start).toHaveBeenCalledTimes(1);
  await fireEvent(link, new Event("pointerleave"));
  expect(stop).toHaveBeenCalledTimes(1);
  await hover(link);
  expect(start).toHaveBeenCalledTimes(2);
  await fireEvent.click(link);
  expect(onclick).toHaveBeenCalledOnce();

  view.unmount();
  expect(stop).toHaveBeenCalledTimes(2);
});

test("focus keeps the data owner mounted after the pointer leaves", async () => {
  const view = render(NewConversationLink, { children });
  await tick();
  const link = view.getByRole("link");

  await fireEvent(link, new FocusEvent("focusin"));
  await hover(link);
  expect(start).toHaveBeenCalledOnce();
  await fireEvent(link, new Event("pointerleave"));
  expect(stop).not.toHaveBeenCalled();
  await fireEvent(link, new FocusEvent("focusout"));
  expect(stop).toHaveBeenCalledOnce();
});

test("touch pointer entry does not start speculative suggestion reads", async () => {
  const view = render(NewConversationLink, { children });
  await tick();
  await hover(view.getByRole("link"), "touch");

  expect(start).not.toHaveBeenCalled();
});
