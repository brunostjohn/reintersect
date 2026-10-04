// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HoverHarness from "./HoverHarness.test.svelte";

const device = vi.hoisted(() => ({ phone: false }));

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    useIsPhone: () => ({
      get current() {
        return device.phone;
      },
    }),
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});

const mounted: Array<ReturnType<typeof mount>> = [];

beforeEach(() => {
  vi.useFakeTimers();
  mounted.push(mount(HoverHarness, { target: document.body }));
  flushSync();
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  device.phone = false;
  vi.useRealTimers();
});

const trigger = () => document.querySelector<HTMLButtonElement>('[data-testid="trigger"]');

const expanded = () => trigger()?.getAttribute("aria-expanded");

const pointer = (type: string, pointerType: string, relatedTarget: EventTarget | null = null) => {
  const event = new MouseEvent(type, { bubbles: true, relatedTarget });
  Object.defineProperty(event, "pointerType", { value: pointerType });

  return event;
};

const advance = (ms: number) => {
  vi.advanceTimersByTime(ms);
  flushSync();
};

describe("useReferenceHover", () => {
  it("opens 700 ms after a mouse pointer enters", () => {
    trigger()?.dispatchEvent(pointer("pointerenter", "mouse"));
    advance(699);
    expect(expanded()).toBe("false");

    advance(1);
    expect(expanded()).toBe("true");
  });

  it("closes 120 ms after the pointer leaves", () => {
    trigger()?.dispatchEvent(pointer("pointerenter", "mouse"));
    advance(700);
    trigger()?.dispatchEvent(pointer("pointerleave", "mouse"));
    advance(119);
    expect(expanded()).toBe("true");

    advance(1);
    expect(expanded()).toBe("false");
  });

  it("stays open when the pointer moves from the trigger onto the card", () => {
    trigger()?.dispatchEvent(pointer("pointerenter", "mouse"));
    advance(700);
    const card = document.querySelector('[data-testid="card"]');
    trigger()?.dispatchEvent(pointer("pointerleave", "mouse", card));
    advance(500);

    expect(expanded()).toBe("true");
  });

  it("ignores touch pointers", () => {
    trigger()?.dispatchEvent(pointer("pointerenter", "touch"));
    advance(2000);

    expect(expanded()).toBe("false");
  });

  it("ignores hover on a phone", () => {
    device.phone = true;
    trigger()?.dispatchEvent(pointer("pointerenter", "mouse"));
    advance(2000);

    expect(expanded()).toBe("false");
  });

  it("opens on focus and keeps the card open while focus stays inside it", () => {
    trigger()?.focus();
    flushSync();
    expect(expanded()).toBe("true");

    document.querySelector<HTMLButtonElement>('[data-testid="inside"]')?.focus();
    flushSync();
    advance(500);
    expect(expanded()).toBe("true");

    const outside = document.createElement("button");
    document.body.append(outside);
    outside.focus();
    flushSync();
    expect(expanded()).toBe("false");
  });

  it("closes on Escape and returns focus to the trigger", () => {
    trigger()?.focus();
    flushSync();
    const inside = document.querySelector<HTMLButtonElement>('[data-testid="inside"]');
    inside?.focus();
    inside?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    flushSync();

    expect(expanded()).toBe("false");
    expect(document.activeElement).toBe(trigger());
  });

  it("moves focus from the trigger into the card on Tab", () => {
    trigger()?.focus();
    flushSync();
    trigger()?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }),
    );
    flushSync();

    expect(document.activeElement).toBe(document.querySelector('[data-testid="inside"]'));
  });

  it.each([
    ['[data-type="externalReference"]', "span", { type: "externalReference" }],
    ['[data-type="mention"]', "span", { type: "mention" }],
    ["a[data-reference-link]", "a", { referenceLink: "" }],
  ])("closes when another trigger %s is hovered", (_selector, tag, dataset) => {
    trigger()?.focus();
    flushSync();
    const next = document.createElement(tag);
    Object.assign(next.dataset, dataset);
    document.body.append(next);
    next.dispatchEvent(pointer("pointerover", "mouse"));
    flushSync();

    expect(expanded()).toBe("false");
  });

  it("stays open when an unrelated element is hovered", () => {
    trigger()?.focus();
    flushSync();
    const other = document.createElement("a");
    document.body.append(other);
    other.dispatchEvent(pointer("pointerover", "mouse"));
    flushSync();

    expect(expanded()).toBe("true");
  });
});
