import { flushSync, tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSearchPrefetchIntent } from "./useSearchPrefetchIntent.svelte";

interface PrefetchOptions {
  queries?: { kind: string; args: unknown };
  ttl?: string;
}

const mocks = vi.hoisted(() => ({
  searches: vi.fn((args: unknown) => ({ kind: "searches", args })),
  usePrefetch: vi.fn<(options: () => PrefetchOptions) => void>(),
}));

vi.mock("@reintersect/zero", () => ({
  queries: { searches: mocks.searches },
}));
vi.mock("@reintersect/zero-svelte", () => ({ usePrefetch: mocks.usePrefetch }));

const activeOptions = () =>
  mocks.usePrefetch.mock.calls.map(([get]) => get()).filter(({ queries }) => queries !== undefined);

afterEach(() => {
  document.body.replaceChildren();
  vi.clearAllMocks();
});

describe("search prefetch intent", () => {
  it("warms recent searches on hover and releases on exit", async () => {
    const node = document.createElement("a");
    document.body.append(node);
    const dispose = $effect.root(() => {
      const intent = useSearchPrefetchIntent();
      const detach = intent.attach(node);
      $effect(() => () => detach());
    });
    flushSync();
    await tick();

    expect(activeOptions()).toEqual([]);
    node.dispatchEvent(new Event("pointerenter"));
    expect(activeOptions()).toEqual([
      { queries: { kind: "searches", args: { limit: 30 } }, ttl: "2m" },
    ]);
    node.dispatchEvent(new Event("pointerleave"));
    expect(activeOptions()).toEqual([]);
    dispose();
  });

  it("warms from keyboard focus and primary touch-down", () => {
    const node = document.createElement("a");
    document.body.append(node);
    const dispose = $effect.root(() => {
      const intent = useSearchPrefetchIntent();
      const detach = intent.attach(node);
      $effect(() => () => detach());
    });
    flushSync();

    node.dispatchEvent(new FocusEvent("focusin"));
    expect(activeOptions()).toHaveLength(1);
    node.dispatchEvent(new FocusEvent("focusout"));
    expect(activeOptions()).toEqual([]);

    const pointerDown = new Event("pointerdown", { bubbles: true });
    Object.defineProperties(pointerDown, {
      button: { value: 0 },
      isPrimary: { value: true },
      pointerType: { value: "touch" },
    });
    node.dispatchEvent(pointerDown);
    expect(activeOptions()).toHaveLength(1);
    dispose();
  });
});
