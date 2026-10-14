// @vitest-environment jsdom

import { projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAnchorTextIndex } from "#svelte/staticRenderer/anchorTextWalker.ts";
import MentionShellHarness from "./MentionShellHarness.test.svelte";

const phoneState = vi.hoisted(() => ({ current: false }));

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { default: HoverCardPrimitive } = await import("./HoverCardPrimitive.test.svelte");
    const Portal = () => undefined;

    return {
      cn: (...classes: Array<string | false | null | undefined>) =>
        classes.filter(Boolean).join(" "),
      Drawer: {
        Content: Portal,
        Root: HoverCardPrimitive,
        Trigger: HoverCardPrimitive,
        Title: Portal,
      },
      HoverCard: {
        Content: HoverCardPrimitive,
        Root: HoverCardPrimitive,
        Trigger: HoverCardPrimitive,
      },
      mergeProps: (...props: Array<Record<string, unknown>>) => Object.assign({}, ...props),
      useIsPhone: () => phoneState,
    };
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn, mergeProps } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn, mergeProps };
});
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/components/Drawer", async () => (await uiStubs()).Drawer);
vi.mock("@reintersect/ui/components/HoverCard", async () => (await uiStubs()).HoverCard);

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  phoneState.current = false;
});

describe("MentionShell", () => {
  it("keeps the mobile drawer closed when focus returns to its trigger", () => {
    vi.useFakeTimers();
    phoneState.current = true;
    const component = mount(MentionShellHarness, { target: document.body });
    mounted.push(component);
    flushSync();

    const trigger = document.querySelector<HTMLElement>(".mention-chip");
    trigger?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    flushSync();
    expect(trigger?.getAttribute("aria-expanded")).toBe("true");

    trigger?.dispatchEvent(new FocusEvent("blur"));
    vi.advanceTimersByTime(120);
    flushSync();
    expect(trigger?.getAttribute("aria-expanded")).toBe("false");

    trigger?.dispatchEvent(new FocusEvent("focus"));
    flushSync();
    expect(trigger?.getAttribute("aria-expanded")).toBe("false");
    expect(component.getDetailsActive()).toBe(false);

    trigger?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    flushSync();
    expect(trigger?.getAttribute("aria-expanded")).toBe("true");
  });

  it("keeps the mobile drawer open after the press-release-click sequence", () => {
    vi.useFakeTimers();
    phoneState.current = true;
    const component = mount(MentionShellHarness, { target: document.body });
    mounted.push(component);
    flushSync();

    const trigger = document.querySelector<HTMLElement>(".mention-chip");
    const press = new MouseEvent("pointerdown", { bubbles: true, button: 0 });
    Object.defineProperty(press, "isPrimary", { value: true });
    Object.defineProperty(press, "pointerType", { value: "touch" });
    trigger?.dispatchEvent(press);
    trigger?.dispatchEvent(new Event("pointerup"));
    trigger?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    flushSync();

    expect(trigger?.getAttribute("aria-expanded")).toBe("true");
    expect(component.getDetailsActive()).toBe(true);
    vi.advanceTimersByTime(120);
    flushSync();
    expect(trigger?.getAttribute("aria-expanded")).toBe("true");
    expect(component.getDetailsActive()).toBe(true);
  });

  it("starts details on a mobile press before opening the drawer", () => {
    vi.useFakeTimers();
    phoneState.current = true;
    const component = mount(MentionShellHarness, { target: document.body });
    mounted.push(component);
    flushSync();
    const trigger = document.querySelector<HTMLElement>(".mention-chip");
    const press = new MouseEvent("pointerdown", { bubbles: true, button: 0 });
    Object.defineProperty(press, "isPrimary", { value: true });
    trigger?.dispatchEvent(press);
    flushSync();
    expect(component.getDetailsActive()).toBe(true);
    trigger?.dispatchEvent(new Event("pointercancel"));
    vi.advanceTimersByTime(120);
    flushSync();
    expect(component.getDetailsActive()).toBe(false);
  });

  it.each([
    { surface: "desktop", isPhone: false },
    { surface: "mobile", isPhone: true },
  ])("renders mention text without changing its document projection on $surface", ({ isPhone }) => {
    phoneState.current = isPhone;
    const component = mount(MentionShellHarness, {
      target: document.body,
    });
    mounted.push(component);
    flushSync();

    const paragraph = document.querySelector<HTMLElement>("p");

    if (!paragraph) throw new Error("Expected a paragraph");

    expect(buildAnchorTextIndex(paragraph).text).toBe(
      projectAnchorText({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "before " },
              {
                type: "mention",
                attrs: { id: "post-1", text: "Post title", itemType: "post" },
              },
              { type: "text", text: " after" },
            ],
          },
        ],
      }),
    );
  });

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
