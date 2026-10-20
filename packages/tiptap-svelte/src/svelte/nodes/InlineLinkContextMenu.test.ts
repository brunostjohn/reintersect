// @vitest-environment jsdom

import { type ComponentProps, flushSync, mount, tick, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Harness from "./InlineLinkContextMenuHarness.test.svelte";

vi.unmock("@reintersect/ui/components/DropdownContextMenu");

vi.hoisted(() =>
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn((media: string) => ({
      matches: false,
      media,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  }),
);

const feedback = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const copy = vi.hoisted(() => vi.fn());

vi.mock("@reintersect/ui/clipboard", () => ({ copyTextToClipboard: copy }));
vi.mock("svelte-sonner", () => ({ toast: feedback }));

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const open = async (
  props: ComponentProps<typeof Harness> = {
    href: "/item#reply-1",
  },
) => {
  mounted.push(mount(Harness, { target: document.body, props }));
  flushSync();
  await tick();
  const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
  document.querySelector("button")?.dispatchEvent(event);
  await tick();
  return event;
};

describe("inline link context menu", () => {
  it.each([{ button: 2 }, { button: 0, ctrlKey: true }])(
    "prevents context-menu presses from focusing the preview trigger: %j",
    async (init) => {
      mounted.push(mount(Harness, { target: document.body, props: { href: "/item" } }));
      flushSync();
      await tick();

      const trigger = document.querySelector<HTMLButtonElement>("[data-testid='inline-link']");
      const press = new MouseEvent("mousedown", { ...init, bubbles: true, cancelable: true });
      trigger?.dispatchEvent(press);

      expect(press.defaultPrevented).toBe(true);
      trigger?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
      await tick();
      expect(document.querySelectorAll('[role="menuitem"]')).toHaveLength(2);
    },
  );

  it.each([{ button: 0 }, { button: 1 }])("preserves ordinary presses: %j", async (init) => {
    mounted.push(mount(Harness, { target: document.body, props: { href: "/item" } }));
    flushSync();
    await tick();

    const press = new MouseEvent("mousedown", { ...init, bubbles: true, cancelable: true });
    document.querySelector("[data-testid='inline-link']")?.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(false);
  });

  it("preserves the wrapped link's natural tab stop", async () => {
    mounted.push(mount(Harness, { target: document.body, props: { href: "/item#reply-1" } }));
    flushSync();
    await tick();

    expect(document.querySelector<HTMLButtonElement>("[data-testid='inline-link']")?.tabIndex).toBe(
      0,
    );
  });

  it("copies an absolute permalink, including its reply fragment, without a toast", async () => {
    const parentMenu = vi.fn();
    const event = await open({ href: "/item#reply-1", onParentOpenChange: parentMenu });
    expect(event.defaultPrevented).toBe(true);
    expect(parentMenu).not.toHaveBeenCalled();

    document.querySelectorAll<HTMLElement>('[role="menuitem"]')[0]?.click();
    await tick();
    expect(copy).toHaveBeenCalledWith(new URL("/item#reply-1", document.baseURI).href);
    expect(feedback.success).not.toHaveBeenCalled();
  });

  it("opens the destination in a separate tab", async () => {
    const openWindow = vi.spyOn(window, "open").mockReturnValue(null);
    await open();
    document.querySelectorAll<HTMLElement>('[role="menuitem"]')[1]?.click();
    await tick();
    expect(openWindow).toHaveBeenCalledWith("/item#reply-1", "_blank", "noopener,noreferrer");
  });

  it("reports clipboard failure without reporting success", async () => {
    copy.mockRejectedValueOnce(new Error("Clipboard denied"));
    await open();
    document.querySelectorAll<HTMLElement>('[role="menuitem"]')[0]?.click();
    await tick();
    expect(feedback.error).toHaveBeenCalledWith("Couldn't copy the link");
    expect(feedback.success).not.toHaveBeenCalled();
  });

  it.each([{ href: undefined }, { href: "/item", disabled: true }])(
    "preserves the native interaction when no menu is available: %j",
    async (props) => {
      const event = await open(props);
      expect(event.defaultPrevented).toBe(false);
      expect(document.querySelector('[role="menu"]')).toBeNull();
    },
  );
});
