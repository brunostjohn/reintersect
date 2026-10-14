import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import PaneMotionGroupHarness from "./PaneMotionGroupHarness.test.svelte";

const group = () => document.body.querySelector<HTMLElement>(".pane-motion-group");

const settling = () => document.body.querySelector("[data-testid='settling']")?.textContent;

afterEach(() => {
  document.body.replaceChildren();
});

describe("PaneMotionGroup", () => {
  it("marks the group animating and settles the lists inside it until the motion finishes", async () => {
    const harness = mount(PaneMotionGroupHarness, { target: document.body });
    flushSync();

    expect(group()?.dataset.paneAnimating).toBeUndefined();
    expect(settling()).toBe("false");

    harness.start("open", 320);
    flushSync();

    expect(group()?.dataset.paneAnimating).toBe("open");
    expect(settling()).toBe("true");

    harness.finish();
    flushSync();

    expect(group()?.dataset.paneAnimating).toBeUndefined();
    expect(settling()).toBe("false");

    await unmount(harness);
  });

  it("finishes on the pane's own flex-grow transition end", async () => {
    const harness = mount(PaneMotionGroupHarness, { target: document.body });
    flushSync();

    harness.start("close", 320);
    flushSync();

    const pane = group()?.querySelector<HTMLElement>(":scope > [data-pane]");
    const event = new Event("transitionend", { bubbles: true });
    Object.defineProperty(event, "propertyName", { value: "flex-grow" });
    pane?.dispatchEvent(event);
    flushSync();

    expect(group()?.dataset.paneAnimating).toBeUndefined();
    expect(settling()).toBe("false");

    await unmount(harness);
  });
});
