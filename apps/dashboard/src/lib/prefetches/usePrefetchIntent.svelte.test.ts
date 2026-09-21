import { render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import PrefetchIntentHarness from "./PrefetchIntentHarness.test.svelte";
import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "./usePrefetchIntent.svelte";

interface PointerOptions {
  button?: number;
  isPrimary?: boolean;
  pointerType?: string;
  target?: EventTarget;
}

const setup = async () => {
  const onIntent = vi.fn();
  const intent = usePrefetchIntent(onIntent);
  const row = document.createElement("div");
  const link = document.createElement("a");
  const action = document.createElement("button");
  row.append(link, action);
  document.body.append(row);

  const detach = intent.attach(row);
  await tick();

  const pointer = (type: string, options: PointerOptions = {}) => {
    const { button = 0, isPrimary = true, pointerType = "mouse", target = row } = options;
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "pointerType", { value: pointerType });
    Object.defineProperty(event, "isPrimary", { value: isPrimary });
    Object.defineProperty(event, "button", { value: button });
    target.dispatchEvent(event);
    return event;
  };

  return { action, detach, intent, link, onIntent, pointer, row };
};

afterEach(() => document.body.replaceChildren());

test("hover intent releases on exit and can warm the same target again", async () => {
  const { intent, onIntent, pointer } = await setup();
  expect(INTENT_PREFETCH_TTL).toBe("2m");
  expect(intent.active).toBe(false);

  pointer("pointerenter");
  expect(intent.active).toBe(true);
  pointer("pointerleave");
  expect(intent.active).toBe(false);
  pointer("pointerenter");
  expect(intent.active).toBe(true);
  expect(onIntent).toHaveBeenCalledTimes(2);
});

test("pointer exit preserves keyboard focus, including focus moving within the row", async () => {
  const { action, intent, link, pointer } = await setup();
  pointer("pointerenter");
  link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  pointer("pointerleave");
  expect(intent.active).toBe(true);

  link.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: action }));
  expect(intent.active).toBe(true);
  action.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
  expect(intent.active).toBe(false);
});

test("focus exit preserves hover until the pointer also leaves", async () => {
  const { intent, link, pointer } = await setup();
  link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  pointer("pointerenter");
  link.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body }));
  expect(intent.active).toBe(true);
  pointer("pointerleave");
  expect(intent.active).toBe(false);
});

test("touch does not arm hover and pointer cancellation releases it", async () => {
  const { intent, onIntent, pointer } = await setup();
  pointer("pointerenter", { pointerType: "touch" });
  expect(intent.active).toBe(false);
  expect(onIntent).not.toHaveBeenCalled();
  pointer("pointerenter", { pointerType: "pen" });
  expect(intent.active).toBe(true);
  pointer("pointercancel", { pointerType: "pen" });
  expect(intent.active).toBe(false);
});

test.each(["mouse", "pen", "touch"])(
  "primary %s pointerdown warms before click and releases on pointerup",
  async (pointerType) => {
    const { action, intent, onIntent, pointer } = await setup();

    const down = pointer("pointerdown", {
      button: 0,
      isPrimary: true,
      pointerType,
      target: action,
    });
    expect(intent.active).toBe(true);
    expect(onIntent).toHaveBeenCalledOnce();
    expect(down.defaultPrevented).toBe(false);

    pointer("pointerup", { isPrimary: true, pointerType, target: action });
    expect(intent.active).toBe(false);
    pointer("click", { target: action });
    expect(onIntent).toHaveBeenCalledOnce();
  },
);

test.each(["mouse", "pen", "touch"])(
  "secondary and non-primary %s pointers do not arm or release a primary intent",
  async (pointerType) => {
    const { action, intent, onIntent, pointer } = await setup();

    pointer("pointerdown", {
      button: 0,
      isPrimary: false,
      pointerType,
      target: action,
    });
    pointer("pointerdown", { button: 1, isPrimary: true, pointerType, target: action });
    pointer("pointerdown", { button: 2, isPrimary: true, pointerType, target: action });
    expect(intent.active).toBe(false);
    expect(onIntent).not.toHaveBeenCalled();

    pointer("pointerdown", {
      button: 0,
      isPrimary: true,
      pointerType,
      target: action,
    });
    pointer("pointerup", { isPrimary: false, pointerType, target: action });
    pointer("pointercancel", { isPrimary: false, pointerType, target: action });
    pointer("pointerleave", { isPrimary: false, pointerType });
    expect(intent.active).toBe(true);
    expect(onIntent).toHaveBeenCalledOnce();

    pointer("pointercancel", { isPrimary: true, pointerType, target: action });
    expect(intent.active).toBe(false);
  },
);

test.each(["mouse", "pen"])(
  "%s drag outside releases pressed intent before an outside pointerup",
  async (pointerType) => {
    const { intent, pointer } = await setup();
    pointer("pointerenter", { pointerType });
    pointer("pointerdown", { pointerType });
    expect(intent.active).toBe(true);

    pointer("pointerleave", { pointerType });
    expect(intent.active).toBe(false);
    pointer("pointerup", { pointerType, target: document.body });
    expect(intent.active).toBe(false);
  },
);

test("mouse release preserves hover until exit", async () => {
  const { intent, pointer } = await setup();
  pointer("pointerenter");
  pointer("pointerdown");
  pointer("pointerup");
  expect(intent.active).toBe(true);

  pointer("pointerleave");
  expect(intent.active).toBe(false);
});

test("touch intent coexists with hover and focus and nested targets", async () => {
  const { action, intent, link, pointer } = await setup();

  pointer("pointerenter");
  link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  pointer("pointerdown", {
    button: 0,
    isPrimary: true,
    pointerType: "touch",
    target: action,
  });
  pointer("pointerleave");
  expect(intent.active).toBe(true);

  pointer("pointerup", { isPrimary: true, pointerType: "touch", target: action });
  expect(intent.active).toBe(true);
  link.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
  expect(intent.active).toBe(false);
});

test("sweeping twenty rows leaves no active hover intents", async () => {
  const rows = await Promise.all(Array.from({ length: 20 }, setup));
  rows.forEach(({ intent, pointer }) => {
    pointer("pointerenter");
    expect(intent.active).toBe(true);
    expect(rows.filter((row) => row.intent.active)).toHaveLength(1);
    pointer("pointerleave");
  });

  expect(rows.filter((row) => row.intent.active)).toHaveLength(0);
});

test("detaching clears both intents and removes listeners before reattaching", async () => {
  const { detach, intent, link, onIntent, pointer, row } = await setup();
  pointer("pointerenter");
  link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  pointer("pointerdown", {
    button: 0,
    isPrimary: true,
    pointerType: "touch",
    target: link,
  });
  expect(intent.active).toBe(true);

  detach();
  expect(intent.active).toBe(false);
  onIntent.mockClear();
  pointer("pointerenter");
  pointer("pointerdown", {
    button: 0,
    isPrimary: true,
    pointerType: "touch",
    target: link,
  });
  link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  expect(intent.active).toBe(false);
  expect(onIntent).not.toHaveBeenCalled();

  const detachAgain = intent.attach(row);
  await tick();
  pointer("pointerenter");
  expect(intent.active).toBe(true);
  expect(onIntent).toHaveBeenCalledOnce();
  detachAgain();
});

test.each(["sidebar", "command"] as const)(
  "%s forwards the attachment, preserves consumer handlers, and cleans up on removal",
  async (kind) => {
    const onIntent = vi.fn();
    const onfocusin = vi.fn();
    const intent = usePrefetchIntent(onIntent);
    const view = render(PrefetchIntentHarness, { kind, intent, onfocusin });
    await tick();
    const target = view.getByTestId("intent-target");
    target.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await tick();

    expect(intent.active).toBe(true);
    expect(onIntent).toHaveBeenCalledOnce();
    expect(onfocusin).toHaveBeenCalledOnce();
    expect(view.getByTestId("intent-state").textContent).toBe("true");

    await view.rerender({ visible: false });
    expect(intent.active).toBe(false);
    target.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(onIntent).toHaveBeenCalledOnce();

    await view.rerender({ visible: true });
    view.getByTestId("intent-target").dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await tick();
    expect(intent.active).toBe(true);
    expect(onIntent).toHaveBeenCalledTimes(2);

    view.unmount();
    await tick();
    expect(intent.active).toBe(false);
  },
);

test("immediate detach cancels deferred pointer listener registration", async () => {
  const onIntent = vi.fn();
  const intent = usePrefetchIntent(onIntent);
  const target = document.createElement("div");
  document.body.append(target);
  const detach = intent.attach(target);
  detach();
  await tick();

  target.dispatchEvent(new Event("pointerenter"));
  expect(intent.active).toBe(false);
  expect(onIntent).not.toHaveBeenCalled();
});
