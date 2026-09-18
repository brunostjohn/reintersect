import { flushSync } from "svelte";
import { expect, it, vi } from "vitest";
import { floatingReplyPane } from "./floatingReplyPane.svelte";

it("positions floating controls within the scrollport, excluding borders and the scrollbar", () => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  const element = document.createElement("div");
  element.getBoundingClientRect = () => new DOMRect(280, 0, 1440, 900);
  Object.defineProperties(element, {
    clientLeft: { value: 1 },
    clientWidth: { value: 1422 },
  });
  const cleanup = $effect.root(() => {
    const pane = floatingReplyPane(() => element);
    flushSync();
    expect(pane.bounds).toMatchObject({ left: 281, width: 1422 });
  });
  cleanup();
  vi.unstubAllGlobals();
});
