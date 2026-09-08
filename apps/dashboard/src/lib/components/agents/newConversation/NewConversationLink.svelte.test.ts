import { fireEvent, render } from "@testing-library/svelte";
import { createRawSnippet, tick } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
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

beforeEach(() => {
  start.mockClear();
  stop.mockClear();
});

test("the sidebar link does not acquire suggestion data until hover or focus", async () => {
  const onclick = vi.fn((event: MouseEvent) => event.preventDefault());
  const view = render(NewConversationLink, { children, onclick, class: "sidebar-link" });
  await tick();
  const link = view.getByRole("link", { name: "New Agent" });

  expect(link.getAttribute("href")).toBe("/agents");
  expect(link.getAttribute("class")).toBe("sidebar-link");
  expect(start).not.toHaveBeenCalled();

  await fireEvent(link, new Event("pointerenter"));
  expect(start).toHaveBeenCalledTimes(1);
  await fireEvent(link, new Event("pointerleave"));
  expect(stop).toHaveBeenCalledTimes(1);
  await fireEvent(link, new Event("pointerenter"));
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
  await fireEvent(link, new Event("pointerenter"));
  expect(start).toHaveBeenCalledOnce();
  await fireEvent(link, new Event("pointerleave"));
  expect(stop).not.toHaveBeenCalled();
  await fireEvent(link, new FocusEvent("focusout"));
  expect(stop).toHaveBeenCalledOnce();
});

test("touch pointer entry does not start speculative suggestion reads", async () => {
  const view = render(NewConversationLink, { children });
  await tick();
  const event = new Event("pointerenter");
  Object.defineProperty(event, "pointerType", { value: "touch" });
  await fireEvent(view.getByRole("link"), event);

  expect(start).not.toHaveBeenCalled();
});
