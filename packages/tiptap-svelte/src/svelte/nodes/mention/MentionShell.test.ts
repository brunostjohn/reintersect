// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import MentionShellHarness from "./MentionShellHarness.test.svelte";

vi.mock("@reintersect/ui", async () => {
  const { default: HoverCardPrimitive } = await import("./HoverCardPrimitive.test.svelte");

  return {
    cn: (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(" "),
    HoverCard: {
      Content: HoverCardPrimitive,
      Root: HoverCardPrimitive,
      Trigger: HoverCardPrimitive,
    },
    mergeProps: (...props: Array<Record<string, unknown>>) => Object.assign({}, ...props),
    useIsPhone: () => ({ current: false }),
  };
});

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("MentionShell", () => {
  it("keeps the hover card open for modified clicks and closes it for primary activation", () => {
    const component = mount(MentionShellHarness, {
      target: document.body,
    });
    mounted.push(component);
    flushSync();

    const trigger = document.querySelector<HTMLElement>(".mention-chip");

    expect(trigger).not.toBeNull();
    expect(trigger?.tagName).toBe("A");
    expect(trigger?.classList).toContain("notiptap");
    expect(trigger?.getAttribute("href")).toBeNull();
    expect(trigger?.getAttribute("draggable")).toBe("false");
    expect(trigger?.getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger?.getAttribute("aria-expanded")).toBe("true");

    component.makeActionable();
    flushSync();

    const actionableTrigger = document.querySelector<HTMLElement>(".mention-chip");

    expect(actionableTrigger).toBe(trigger);
    expect(actionableTrigger?.getAttribute("href")).toBe("#mention-target");
    expect(actionableTrigger?.getAttribute("aria-haspopup")).toBe("dialog");
    expect(actionableTrigger?.getAttribute("aria-expanded")).toBe("true");

    const modifiedClick = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      metaKey: true,
    });
    const primaryClick = new MouseEvent("click", { bubbles: true, cancelable: true });

    expect(actionableTrigger?.dispatchEvent(modifiedClick)).toBe(true);
    flushSync();
    expect(actionableTrigger?.getAttribute("aria-expanded")).toBe("true");
    expect(component.getActivationCount()).toBe(0);

    expect(actionableTrigger?.dispatchEvent(primaryClick)).toBe(false);
    flushSync();
    expect(actionableTrigger?.getAttribute("aria-expanded")).toBe("false");
    expect(component.getActivationCount()).toBe(1);
  });

  it("opens details on keyboard focus and releases them after focus leaves", () => {
    vi.useFakeTimers();
    const component = mount(MentionShellHarness, {
      target: document.body,
    });
    mounted.push(component);
    flushSync();

    const trigger = document.querySelector<HTMLElement>(".mention-chip");

    trigger?.dispatchEvent(new FocusEvent("focus"));
    flushSync();
    expect(trigger?.getAttribute("aria-expanded")).toBe("true");
    expect(component.getDetailsActive()).toBe(true);

    trigger?.dispatchEvent(new FocusEvent("blur"));
    vi.advanceTimersByTime(120);
    flushSync();
    expect(trigger?.getAttribute("aria-expanded")).toBe("false");
    expect(component.getDetailsActive()).toBe(false);
  });
});
