import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_WORKING_LINE, pickWorkingLine } from "$lib/components/agents/workingLines";
import { WORKING_LINES } from "$lib/components/agents/workingLines/workingLineCatalogue";
import { useWorkingLine } from "./useWorkingLine.svelte";

interface FlagResult {
  key: string;
  enabled: boolean;
}

const posthogMock = vi.hoisted(() => {
  const handlers = new Set<() => void>();
  const results = new Map<string, FlagResult>();

  return {
    handlers,
    results,
    getFeatureFlagResult: vi.fn((key: string) => results.get(key)),
    onFeatureFlags: vi.fn((handler: () => void) => {
      handlers.add(handler);

      return () => handlers.delete(handler);
    }),
    deliver: (result: FlagResult) => {
      results.set(result.key, result);
      for (const handler of handlers) handler();
    },
  };
});

vi.mock("$lib/posthog", () => ({ posthog: posthogMock }));
vi.mock("$lib/constants", () => ({ dev: false }));

const MESSAGE_ID = "cmf3q8x2p0000abcd1234wxyz";

const mount = (messageId = MESSAGE_ID) => {
  const holder = $state<{ store?: ReturnType<typeof useWorkingLine> }>({});
  const cleanup = $effect.root(() => {
    holder.store = useWorkingLine(() => ({ messageId }));
  });

  flushSync();
  const { store } = holder;
  if (!store) throw new Error("Expected working line store");

  return { cleanup, store };
};

afterEach(() => {
  posthogMock.handlers.clear();
  posthogMock.results.clear();
});

describe("useWorkingLine", () => {
  it("leaves everyone without the flag on the default line", () => {
    const { cleanup, store } = mount();

    expect(store.lineFor(0)).toEqual(DEFAULT_WORKING_LINE);

    cleanup();
  });

  it("picks the message's own line once the flag arrives enabled", () => {
    posthogMock.results.set("agentsWorkingLineRetarded", {
      key: "agentsWorkingLineRetarded",
      enabled: true,
    });

    const { cleanup, store } = mount();

    expect(store.lineFor(0)).toEqual(
      pickWorkingLine({ lines: WORKING_LINES, messageId: MESSAGE_ID }),
    );

    cleanup();
  });

  it("moves off the default when PostHog turns the flag on later", () => {
    const { cleanup, store } = mount("cmf000000000zzzzyyyyxxxx1");

    expect(store.lineFor(0)).toEqual(DEFAULT_WORKING_LINE);

    posthogMock.deliver({ key: "agentsWorkingLineRetarded", enabled: true });
    flushSync();

    expect(store.lineFor(0)).toEqual(
      pickWorkingLine({ lines: WORKING_LINES, messageId: "cmf000000000zzzzyyyyxxxx1" }),
    );

    cleanup();
  });

  it("seeds every chain after the first on its own index", () => {
    posthogMock.results.set("agentsWorkingLineRetarded", {
      key: "agentsWorkingLineRetarded",
      enabled: true,
    });

    const { cleanup, store } = mount();

    expect(store.lineFor(1)).toEqual(
      pickWorkingLine({ lines: WORKING_LINES, messageId: `${MESSAGE_ID}-1` }),
    );
    expect(store.lineFor(2)).toEqual(
      pickWorkingLine({ lines: WORKING_LINES, messageId: `${MESSAGE_ID}-2` }),
    );

    cleanup();
  });
});
