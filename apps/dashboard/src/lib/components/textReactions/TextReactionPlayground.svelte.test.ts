import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import TextReactionPlayground from "./TextReactionPlayground.svelte";
import {
  ORPHANED_REACTIONS,
  POPULATED_REACTIONS,
  SHIP_ANCHOR,
  WHOLE_REACTIONS,
} from "./textReactionStoryFixtures.ts";

const { capture } = vi.hoisted(() => ({ capture: vi.fn() }));

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));
vi.mock("$lib/posthog", () => ({
  posthog: {
    _isIdentified: () => false,
    getFeatureFlagResult: () => undefined,
    onFeatureFlags: () => () => undefined,
  },
}));

const RANGE_RECT = new DOMRect(10, 10, 120, 20);

class StubResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

class StubPointerEvent extends MouseEvent {
  readonly pointerType: string;

  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerType = init.pointerType ?? "mouse";
  }
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", StubResizeObserver);
  if (typeof globalThis.PointerEvent === "undefined") {
    vi.stubGlobal("PointerEvent", StubPointerEvent);
  }
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value: () => ({ cancel: () => undefined, finished: Promise.resolve(), onfinish: null }),
  });
  Object.defineProperty(Range.prototype, "getClientRects", {
    configurable: true,
    value: () => [RANGE_RECT],
  });
  Object.defineProperty(Range.prototype, "getBoundingClientRect", {
    configurable: true,
    value: () => RANGE_RECT,
  });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(Element.prototype, "animate");
  Reflect.deleteProperty(Range.prototype, "getClientRects");
  Reflect.deleteProperty(Range.prototype, "getBoundingClientRect");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

class FakeHighlight extends Set<AbstractRange> {}

const highlightText = (registry: Map<string, FakeHighlight>, name: string) =>
  [...(registry.get(name) ?? [])].map((range) => (range as Range).toString());

const orphanedCount = () => screen.getByTestId("text-reaction-orphaned-count").textContent;

test("anchored reactions that resolve are not reported as orphaned", async () => {
  render(TextReactionPlayground, { reactions: POPULATED_REACTIONS });

  await waitFor(() => expect(orphanedCount()).toMatch(/^0\s+reaction ranges/));
});

test("an anchor missing from the text is reported as orphaned", async () => {
  render(TextReactionPlayground, { reactions: ORPHANED_REACTIONS });

  await waitFor(() => expect(orphanedCount()).toMatch(/^1\s+reaction ranges/));
});

test("whole reactions open no card", async () => {
  render(TextReactionPlayground, { reactions: WHOLE_REACTIONS, open: true });

  await waitFor(() => expect(orphanedCount()).toMatch(/^0\s+reaction ranges/));
  expect(screen.queryByText("Add reaction")).toBeNull();
});

test("clicking a range opens the card and reacting records the text card source", async () => {
  render(TextReactionPlayground, { reactions: POPULATED_REACTIONS, open: true });

  await fireEvent.click(await screen.findByRole("button", { name: /^Add 🚀 reaction/ }));

  expect(capture).toHaveBeenCalledWith("post_reaction_selected", {
    action: "add",
    emoji: "🚀",
    post_id: "post-story",
    target_circle_id: "circle-story",
    source: "text_card",
    snap: "none",
  });
  expect(await screen.findByRole("button", { name: /^Remove 🚀 reaction/ })).not.toBeNull();
});

test("a failed reaction mutation surfaces a toast", async () => {
  render(TextReactionPlayground, {
    reactions: POPULATED_REACTIONS,
    open: true,
    failMutations: true,
  });

  await fireEvent.click(await screen.findByRole("button", { name: /^Add 🚀 reaction/ }));

  expect(await screen.findByText("Couldn't add your reaction.")).not.toBeNull();
});

test("each anchored body registers its reacted ranges and selection feedback", async () => {
  const registry = new Map<string, FakeHighlight>();
  const unregister = vi.fn();
  const registerContainer = vi.fn(() => unregister);

  vi.stubGlobal("Highlight", FakeHighlight);
  vi.stubGlobal("CSS", { highlights: registry });

  const { unmount } = render(TextReactionPlayground, {
    props: { reactions: POPULATED_REACTIONS },
    context: new Map([["selectionAnchorState", { registerContainer }]]),
  });

  await waitFor(() => expect(registerContainer).toHaveBeenCalledTimes(1));

  const [container, handle] = registerContainer.mock.calls[0] as unknown as [
    HTMLElement,
    {
      anchors: () => ReadonlyArray<{ key: string }>;
      setSelectionTarget: (key: string | null) => void;
      setPreview: (range: Range | null) => void;
    },
  ];
  const shipKey = handle.anchors().find(({ key }) => key.endsWith(SHIP_ANCHOR.exact))?.key;
  const preview = document.createRange();

  expect(container.textContent).toContain(SHIP_ANCHOR.exact);
  expect(shipKey).toBeDefined();

  handle.setSelectionTarget(shipKey ?? null);

  expect(highlightText(registry, "rei-text-anchor-active")).toEqual([SHIP_ANCHOR.exact]);

  handle.setSelectionTarget(null);
  preview.selectNodeContents(container);
  handle.setPreview(preview);

  expect(highlightText(registry, "rei-text-anchor-active")).toEqual([]);
  expect(registry.get("rei-text-anchor-preview")?.has(preview)).toBe(true);

  unmount();

  expect(unregister).toHaveBeenCalledTimes(1);
  expect(registry.get("rei-text-anchor-preview")?.has(preview) ?? false).toBe(false);
});
