import type { ComponentProps } from "svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import CatchUpNotice from "./CatchUpNotice.svelte";
import { CATCH_UP_ACTIVE_MS } from "./catchUpActivity";
import { CATCH_UP_FIXTURES } from "./catchUpFixtures";

type NoticeProps = ComponentProps<typeof CatchUpNotice>;

HTMLElement.prototype.animate = () => ({ cancel: vi.fn() }) as never;

const mounted: Array<() => Promise<void>> = [];

const render = (overrides: Partial<NoticeProps> = {}) => {
  const onDismiss = vi.fn();
  const onOpen = vi.fn();
  const target = document.createElement("div");
  const outside = document.createElement("button");

  document.body.append(target, outside);

  const component = mount(CatchUpNotice, {
    target,
    props: { catchUp: CATCH_UP_FIXTURES.fiveLines, onDismiss, onOpen, ...overrides },
  });

  flushSync();
  mounted.push(async () => {
    await unmount(component);
    target.remove();
    outside.remove();
  });

  return { target, outside, onDismiss, onOpen };
};

const text = (node: Element) => node.textContent?.replace(/\s+/gu, " ").trim() ?? "";

const listening = () => new Promise((resolve) => setTimeout(resolve));

const move = (timeStamp: number) => {
  const event = new PointerEvent("pointermove", { bubbles: true });

  Object.defineProperty(event, "timeStamp", { value: timeStamp });
  window.dispatchEvent(event);
};

afterEach(async () => {
  for (const dispose of mounted.splice(0)) await dispose();
});

describe("CatchUpNotice", () => {
  it("leads with the headline and lists the lines", () => {
    const { target } = render();
    const lines = [...target.querySelectorAll("ol > li")].map(text);

    expect(text(target)).toContain("While you were out");
    expect(text(target)).toContain("on the pricing page now");
    expect(lines).toHaveLength(5);
    expect(lines[0]).toContain("Mentioned you: Grace Hopper");
    expect(lines[0]).toContain("21:12");
  });

  it("leads with a note left for the viewer", () => {
    const { target } = render({ catchUp: CATCH_UP_FIXTURES.noteForYou });
    const lines = [...target.querySelectorAll("ol > li")].map(text);

    expect(lines[0]).toContain("Note for you: Sam Altmore");
    expect(lines[0]).toContain("finance wants the annual numbers by Friday");
  });

  it("rests at full opacity once it has entered", () => {
    const { target } = render();
    const card = target.querySelector<HTMLElement>("[role='status']");

    expect(card?.style.opacity).toBe("");
    expect([...(card?.classList ?? [])].some((name) => name.startsWith("opacity-"))).toBe(false);
  });

  it("says nothing was missed when the room heard nothing worth noting", () => {
    const { target } = render({ catchUp: CATCH_UP_FIXTURES.nothingMissed });

    expect(text(target)).toContain("Nothing you missed.");
    expect(target.querySelector("ol")).toBeNull();
  });

  it("says the room wasn't listening when the listener was down the whole time", () => {
    const { target } = render({ catchUp: CATCH_UP_FIXTURES.notListened });

    expect(text(target)).toContain("The room wasn't listening while you were out.");
    expect(text(target)).not.toContain("Nothing you missed.");
  });

  it("shows only the headline when that's all there is", () => {
    const { target } = render({ catchUp: CATCH_UP_FIXTURES.headlineOnly });

    expect(text(target)).toContain("on the pricing page now");
    expect(text(target)).not.toContain("Nothing you missed.");
    expect(target.querySelector("ol")).toBeNull();
  });

  it("opens a line in full once and reports it", () => {
    const { target, onOpen } = render();
    const line = target.querySelector<HTMLButtonElement>("ol > li button");

    line?.click();
    flushSync();

    expect(line?.getAttribute("aria-expanded")).toBe("true");
    expect(onOpen).toHaveBeenCalledWith(CATCH_UP_FIXTURES.fiveLines.lines[0]);

    line?.click();
    flushSync();

    expect(line?.getAttribute("aria-expanded")).toBe("false");
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("dismisses from the close button", () => {
    const { target, onDismiss } = render();

    target.querySelector<HTMLButtonElement>("button[aria-label='Dismiss']")?.click();

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("dismisses on a press outside and stays on a press inside", async () => {
    const { target, outside, onDismiss } = render();

    await listening();

    target.querySelector("ol")?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));

    expect(onDismiss).not.toHaveBeenCalled();

    outside.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("stays up through the press that brought it", async () => {
    const outside = document.createElement("button");
    const target = document.createElement("div");
    const onDismiss = vi.fn();
    const mountOnPress = () => {
      const component = mount(CatchUpNotice, {
        target,
        props: { catchUp: CATCH_UP_FIXTURES.fiveLines, onDismiss },
      });

      flushSync();
      mounted.push(async () => {
        await unmount(component);
        target.remove();
        outside.remove();
      });
    };

    document.body.append(target, outside);
    document.addEventListener("pointerdown", mountOnPress, { capture: true, once: true });
    outside.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));

    expect(target.querySelector("[role='status']")).not.toBeNull();
    expect(onDismiss).not.toHaveBeenCalled();

    await listening();
    outside.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("dismisses after twenty seconds of pointer movement", async () => {
    const { onDismiss } = render();

    await listening();
    const steps = CATCH_UP_ACTIVE_MS / 250;

    for (const step of Array.from({ length: steps }, (_, index) => index)) move(step * 250);

    expect(onDismiss).not.toHaveBeenCalled();

    move(CATCH_UP_ACTIVE_MS);

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
