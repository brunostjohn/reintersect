import type { AnchoredReactionSurface } from "./anchoredReactionSurface.svelte.ts";
import type { SelectionAnchorTarget } from "./types.ts";
import { textAnchorKey } from "@reintersect/tiptap/isomorphic";
import { cleanup, render, screen, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import AnchoredReactionSurfacePlayground from "./AnchoredReactionSurfacePlayground.svelte";
import {
  LAUNCH_ANCHOR,
  ORPHANED_SURFACE_REACTIONS,
  SUPPORT_ANCHOR,
  SURFACE_KEY_PREFIX,
  SURFACE_REACTIONS,
} from "./anchoredReactionSurfaceFixtures.ts";

const RANGE_RECT = new DOMRect(10, 10, 120, 20);

class StubResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", StubResizeObserver);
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

const renderSurface = (props: Record<string, unknown>) => {
  const captured: { surface?: AnchoredReactionSurface } = {};
  const onsurface = (surface: AnchoredReactionSurface) => {
    captured.surface = surface;
  };
  const result = render(AnchoredReactionSurfacePlayground, { props: { ...props, onsurface } });

  return { ...result, surface: () => captured.surface };
};

const orphanedCount = () =>
  screen.getByTestId("anchored-surface-orphaned-count").textContent?.trim();

test("a guest surface resolves plain reaction data without Zero or a signed-in member", async () => {
  const { surface } = renderSurface({ reactions: SURFACE_REACTIONS });

  await waitFor(() => expect(surface()?.container).not.toBeNull());
  await tick();

  expect(orphanedCount()).toBe("0");
  expect(surface()?.readOnly).toBe(true);
  expect(surface()?.groups.map(({ key }) => key)).toEqual([
    `${SURFACE_KEY_PREFIX}${textAnchorKey(LAUNCH_ANCHOR)}`,
    `${SURFACE_KEY_PREFIX}${textAnchorKey(SUPPORT_ANCHOR)}`,
  ]);
});

test("an anchor missing from the text is reported as orphaned", async () => {
  renderSurface({ reactions: ORPHANED_SURFACE_REACTIONS });

  await waitFor(() => expect(orphanedCount()).toBe("1"));
});

test("clicking a range opens the card with names from the surface's own actors", async () => {
  renderSurface({ reactions: SURFACE_REACTIONS, open: true });

  expect(await screen.findByRole("img", { name: "Ada and Lin reacted with 🎯" })).not.toBeNull();
  expect(screen.getByRole("img", { name: "You reacted with 👀" })).not.toBeNull();
});

test("reacting hands the emoji and anchor to the surface unless the viewer already reacted", async () => {
  const react = vi.fn();
  const unreact = vi.fn();
  const { surface } = renderSurface({ reactions: SURFACE_REACTIONS, react, unreact });

  await waitFor(() => expect(surface()?.groups).toHaveLength(2));

  const [launch] = surface()?.groups ?? [];
  if (!launch) throw new Error("missing launch group");

  surface()?.react(launch, "🎯");
  surface()?.react(launch, "👀");
  surface()?.unreact(launch, "🎯");
  surface()?.unreact(launch, "👀");

  expect(surface()?.readOnly).toBe(false);
  expect(react).toHaveBeenCalledExactlyOnceWith("🎯", LAUNCH_ANCHOR);
  expect(unreact).toHaveBeenCalledExactlyOnceWith("👀", LAUNCH_ANCHOR);
});

test("the container registers its selection target and reacted ranges", async () => {
  const unregister = vi.fn();
  const registerContainer = vi.fn(() => unregister);
  const target: SelectionAnchorTarget = {
    kind: "surface",
    id: "segment-4",
    copySource: null,
    actions: { teamId: "circle-1", canReact: () => false, react: () => undefined },
  };

  const { unmount } = render(AnchoredReactionSurfacePlayground, {
    props: { reactions: SURFACE_REACTIONS, target },
    context: new Map([["selectionAnchorState", { registerContainer }]]),
  });

  await waitFor(() => expect(registerContainer).toHaveBeenCalledTimes(1));

  const [container, handle] = registerContainer.mock.calls[0] as unknown as [
    HTMLElement,
    { target: () => SelectionAnchorTarget | null; anchors: () => ReadonlyArray<{ key: string }> },
  ];

  expect(container.dataset.anchorKind).toBe("callSegment");
  expect(handle.target()).toBe(target);
  expect(handle.anchors().map(({ key }) => key.startsWith(SURFACE_KEY_PREFIX))).toEqual([
    true,
    true,
  ]);

  unmount();

  expect(unregister).toHaveBeenCalledTimes(1);
});
