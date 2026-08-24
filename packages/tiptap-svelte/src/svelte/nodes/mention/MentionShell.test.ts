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
  };
});

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("MentionShell", () => {
  it("keeps the hover-card trigger mounted when a mention becomes actionable", () => {
    const component = mount(MentionShellHarness, {
      target: document.body,
    });
    mounted.push(component);
    flushSync();

    const trigger = document.querySelector<HTMLElement>(".mention-chip");

    expect(trigger).not.toBeNull();
    expect(trigger?.getAttribute("role")).toBeNull();
    expect(trigger?.getAttribute("aria-haspopup")).toBeNull();
    expect(trigger?.getAttribute("aria-expanded")).toBeNull();

    component.makeActionable();
    flushSync();

    const actionableTrigger = document.querySelector<HTMLElement>(".mention-chip");

    expect(actionableTrigger).toBe(trigger);
    expect(actionableTrigger?.getAttribute("role")).toBe("button");
    expect(actionableTrigger?.tabIndex).toBe(0);
    expect(actionableTrigger?.getAttribute("aria-haspopup")).toBe("dialog");
    expect(actionableTrigger?.getAttribute("aria-expanded")).toBe("false");
  });
});
