import { cleanup, render, waitFor } from "@testing-library/svelte";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import RecapChatPlayground from "./RecapChatPlayground.svelte";

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const VIEWPORT_PX = 600;

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(VIEWPORT_PX);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(360);
});

afterEach(() => {
  cleanup();
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("anchors each member chat message for quoting and keeps its reactions", async () => {
  const { container } = render(RecapChatPlayground);

  await waitFor(() => expect(container.textContent).toContain("👍"));
  expect(container.querySelectorAll('[data-anchor-kind="callMessage"]').length).toBeGreaterThan(0);
});
