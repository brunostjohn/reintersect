import type { ConversationCard } from "$lib/components/circleChat/types";
import { cleanup, render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PaneHeader from "./PaneHeader.svelte";
import PaneHeaderHarness from "./PaneHeaderHarness.test.svelte";

const mocks = vi.hoisted(() => ({
  fullRenders: 0,
  barProps: undefined as { live?: boolean } | undefined,
}));

vi.mock("$lib/components/zero", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/components/zero")>()),
  useZeroQuery: (query: () => unknown) => {
    query();

    return { current: undefined, stale: false, complete: true, error: undefined };
  },
}));
vi.mock("$lib/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/hooks")>()),
  useMemoryExtrasFeature: () => ({ current: true, resolved: true }),
}));
vi.mock("$lib/preferences", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/preferences")>()),
  useAgentNoun: () => ({ lower: "agent", lowerPlural: "agents" }),
}));
vi.mock("$lib/components/connect/circleConnection.svelte", () => ({
  useCircleConnection: () => ({ writable: true, complete: true, readOnly: false }),
}));
vi.mock("$lib/components/calls/postCallsState.svelte", () => ({
  providePostCallsState: () => undefined,
  usePostCallsState: () => ({ enabled: false }),
}));
vi.mock("$lib/components/circleChat/corrections/corrections.svelte", () => ({
  provideConversationCorrections: () => undefined,
}));
vi.mock("./PaneHeaderFull.svelte", () => ({
  default: () => {
    mocks.fullRenders += 1;
  },
}));
vi.mock("./PaneHeaderBar.svelte", () => ({
  default: (_anchor: unknown, props: { live?: boolean }) => {
    mocks.barProps = props;
  },
}));

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  mocks.fullRenders = 0;
  mocks.barProps = undefined;
});

const CARD = { postId: "post", title: "Launch plan" } as unknown as ConversationCard;

describe("PaneHeader", () => {
  it.each(["drawer", "side"] as const)(
    "mounts in the %s placement even when queries read the conversation eagerly",
    (placement) => {
      render(PaneHeader, {
        card: null,
        postId: "post",
        teamId: "circle",
        teamSlug: "backend",
        placement,
        onclose: vi.fn(),
        onjump: vi.fn(),
      });

      expect(mocks.fullRenders).toBe(1);
    },
  );

  it("keeps the collapsed bar's actions and menu unmounted until the pane settles", () => {
    const { component } = render(PaneHeaderHarness, {
      card: CARD,
      postId: "post",
      teamId: "circle",
      teamSlug: "backend",
      placement: "side",
      onclose: vi.fn(),
      onjump: vi.fn(),
      settled: false,
    });

    expect(mocks.barProps?.live).toBe(false);

    component.settle();
    flushSync();

    expect(mocks.barProps?.live).toBe(true);
  });
});
