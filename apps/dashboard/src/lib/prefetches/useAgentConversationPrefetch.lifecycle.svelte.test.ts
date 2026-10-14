import { getAgentConversationOpenQueries } from "@reintersect/zero";
import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import AgentPrefetchHarness from "./AgentPrefetchHarness.test.svelte";
import { PREFETCH_INTENT_REST_MS } from "./usePrefetchIntent.svelte";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
});

const hover = (link: HTMLAnchorElement, pointerType = "mouse") => {
  const enter = new Event("pointerenter");
  const move = new Event("pointermove");

  Object.defineProperty(enter, "pointerType", { value: pointerType });
  Object.defineProperties(move, {
    pointerType: { value: pointerType },
    movementX: { value: 3 },
    movementY: { value: 0 },
  });
  link.dispatchEvent(enter);
  link.dispatchEvent(move);
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
  flushSync();
};

const setup = () => {
  const state = $state({ id: "conversation-a", enabled: true });
  const preload = vi.fn((_query: unknown, _options: unknown) => ({
    cleanup: vi.fn(),
    completion: Promise.withResolvers<void>(),
    get complete() {
      return this.completion.promise;
    },
  }));
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(AgentPrefetchHarness, {
    target,
    context: new Map([[ZERO_CONTEXT_KEY, { current: { preload } }]]),
    props: { getOptions: () => state },
  });
  flushSync();
  const link = target.querySelector("a");
  if (!link) throw new Error("Missing conversation link");

  return { state, preload, target, component, link };
};

test("releases real preload handles on exit, target changes, downgrade, and unmount", async () => {
  const { state, preload, target, component, link } = setup();
  try {
    expect(preload).not.toHaveBeenCalled();
    hover(link);
    const open = getAgentConversationOpenQueries({ conversationId: state.id });
    expect(preload.mock.calls).toEqual([
      [open.conversation, { ttl: "2m" }],
      [open.rootMessages, { ttl: "2m" }],
      [open.firstEventPage, { ttl: "2m" }],
      [open.queuedMessages, { ttl: "2m" }],
      [open.panelTabs, { ttl: "2m" }],
    ]);

    link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    link.dispatchEvent(new Event("pointerleave"));
    flushSync();
    expect(preload.mock.results.every(({ value }) => value.cleanup.mock.calls.length === 0)).toBe(
      true,
    );
    link.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    flushSync();
    expect(preload.mock.results.every(({ value }) => value.cleanup.mock.calls.length === 1)).toBe(
      true,
    );

    hover(link);
    expect(preload).toHaveBeenCalledTimes(10);
    state.id = "conversation-b";
    flushSync();
    expect(preload).toHaveBeenCalledTimes(15);
    expect(
      preload.mock.results.slice(0, 10).every(({ value }) => value.cleanup.mock.calls.length === 1),
    ).toBe(true);

    state.enabled = false;
    flushSync();
    expect(preload.mock.results.every(({ value }) => value.cleanup.mock.calls.length === 1)).toBe(
      true,
    );
    state.enabled = true;
    flushSync();
    expect(preload).toHaveBeenCalledTimes(20);
  } finally {
    await unmount(component);
    target.remove();
  }
  expect(preload.mock.results.every(({ value }) => value.cleanup.mock.calls.length === 1)).toBe(
    true,
  );
  for (const { value } of preload.mock.results) value.completion.resolve();
  await Promise.resolve();
  expect(preload).toHaveBeenCalledTimes(20);
});

test("ignores touch hover and can warm again after remount", async () => {
  for (const _ of [0, 1]) {
    const { preload, target, component, link } = setup();
    try {
      hover(link, "touch");
      expect(preload).not.toHaveBeenCalled();
      link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
      flushSync();
      expect(preload).toHaveBeenCalledTimes(5);
    } finally {
      await unmount(component);
      target.remove();
    }
    expect(preload.mock.results.every(({ value }) => value.cleanup.mock.calls.length === 1)).toBe(
      true,
    );
  }
});
