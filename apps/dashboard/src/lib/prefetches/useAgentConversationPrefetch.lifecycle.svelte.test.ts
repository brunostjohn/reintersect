import { getInitialAgentConversationEventPageQuery, queries } from "@reintersect/zero";
import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { flushSync, mount, unmount } from "svelte";
import { expect, test, vi } from "vitest";
import AgentPrefetchHarness from "./AgentPrefetchHarness.test.svelte";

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
    link.dispatchEvent(new Event("pointerenter"));
    flushSync();
    expect(preload.mock.calls).toEqual([
      [queries.ai.conversation({ id: state.id }), { ttl: "2m" }],
      [getInitialAgentConversationEventPageQuery({ conversationId: state.id }), { ttl: "2m" }],
      [queries.ai.queuedMessages({ conversationId: state.id }), { ttl: "2m" }],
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

    link.dispatchEvent(new Event("pointerenter"));
    flushSync();
    expect(preload).toHaveBeenCalledTimes(6);
    state.id = "conversation-b";
    flushSync();
    expect(preload).toHaveBeenCalledTimes(9);
    expect(
      preload.mock.results.slice(0, 6).every(({ value }) => value.cleanup.mock.calls.length === 1),
    ).toBe(true);

    state.enabled = false;
    flushSync();
    expect(preload.mock.results.every(({ value }) => value.cleanup.mock.calls.length === 1)).toBe(
      true,
    );
    state.enabled = true;
    flushSync();
    expect(preload).toHaveBeenCalledTimes(12);
  } finally {
    await unmount(component);
    target.remove();
  }
  expect(preload.mock.results.every(({ value }) => value.cleanup.mock.calls.length === 1)).toBe(
    true,
  );
  for (const { value } of preload.mock.results) value.completion.resolve();
  await Promise.resolve();
  expect(preload).toHaveBeenCalledTimes(12);
});

test("ignores touch hover and can warm again after remount", async () => {
  for (const _ of [0, 1]) {
    const { preload, target, component, link } = setup();
    try {
      const touch = new Event("pointerenter");
      Object.defineProperty(touch, "pointerType", { value: "touch" });
      link.dispatchEvent(touch);
      flushSync();
      expect(preload).not.toHaveBeenCalled();
      link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
      flushSync();
      expect(preload).toHaveBeenCalledTimes(3);
    } finally {
      await unmount(component);
      target.remove();
    }
    expect(preload.mock.results.every(({ value }) => value.cleanup.mock.calls.length === 1)).toBe(
      true,
    );
  }
});
