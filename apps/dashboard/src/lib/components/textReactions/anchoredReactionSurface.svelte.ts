import type { TextAnchor } from "@reintersect/tiptap/isomorphic";
import type { Attachment } from "svelte/attachments";
import type { AnchoredReactionSurfaceInput, TextReactionGroup } from "./types.ts";
import {
  type AnchorHighlightController,
  type AnchorHighlightEntry,
  createAnchorHighlightController,
  type ResolvedAnchorHighlight,
} from "@reintersect/tiptap-svelte";
import {
  estimateMarkerWidth,
  type MarkerBox,
  markerClientBox,
  placeMarker,
  selectMarkerEmojis,
  TEXT_REACTION_MARKER_GAP_PX,
  TEXT_REACTION_MARKER_GUTTER_PX,
  type TextReactionMarkerPosition,
} from "@reintersect/tiptap-svelte/textReactionMarkers";
import { useIsPhone } from "@reintersect/ui";
import { Array, Option, pipe } from "effect";
import { untrack } from "svelte";
import { provideTextReactionResolution } from "$lib/components/reactions/textReactionResolution";
import { useSelectionAnchor } from "./selectionAnchor.svelte.ts";
import { orphanedTextAnchorKeys } from "./textReactionGroups.ts";
import { markerObstacles, type OpenPoint, rectNearest } from "./textReactionObstacles.ts";

const INTERACTIVE_TAP_TARGETS = "a, button, [role='button'], input, textarea, select, summary"; // i18n-ignore: CSS selector

const resolvedRange = (resolved: readonly ResolvedAnchorHighlight[], key: string) =>
  pipe(
    Array.findFirst(resolved, (highlight) => highlight.key === key),
    Option.map(({ range }) => range),
    Option.getOrNull,
  );

const hasTextSelection = (element: HTMLElement) =>
  element.ownerDocument.getSelection()?.isCollapsed === false;

const viewerReaction = (group: TextReactionGroup, emoji: string) =>
  pipe(
    Array.findFirst(group.rows, (row) => row.emoji === emoji),
    Option.flatMapNullable(({ myReactionId }) => myReactionId),
  );

type OpenAnchor = { source: "text"; point: OpenPoint } | { source: "marker" };

interface MarkerPlacementState {
  positions: ReadonlyArray<readonly [string, TextReactionMarkerPosition]>;
  obstacles: readonly MarkerBox[];
}

export const useAnchoredReactionSurface = (get: () => AnchoredReactionSurfaceInput) => {
  const isPhone = useIsPhone();
  const selectionAnchor = useSelectionAnchor();

  let container = $state.raw<HTMLElement | null>(null);
  let markerLayer = $state.raw<HTMLElement | null>(null);
  let markerPositions = $state.raw<ReadonlyMap<string, TextReactionMarkerPosition>>(new Map());
  let controller = $state.raw<AnchorHighlightController | null>(null);
  let resolvedKeys = $state.raw<ReadonlySet<string> | null>(null);
  let transientEntries = $state.raw<readonly AnchorHighlightEntry[]>([]);

  let openKey = $state<string | null>(null);
  let selectionTargetKey = $state<string | null>(null);
  let lastOpenKey = $state<string | null>(null);
  let openAnchor = $state.raw<OpenAnchor | null>(null);

  const groups = $derived(get().groups);
  const groupKeys = $derived(new Set(Array.map(groups, ({ key }) => key)));
  const entries = $derived([
    ...Array.map(groups, ({ key, anchor }): AnchorHighlightEntry => ({ key, anchor })),
    ...transientEntries,
  ]);
  const orphanedKeys = $derived(orphanedTextAnchorKeys({ groups, resolvedKeys }));
  const open = $derived(groups.find(({ key }) => key === openKey) ?? null);
  const lastOpen = $derived(groups.find(({ key }) => key === lastOpenKey) ?? null);
  const surface = $derived(isPhone.current ? "drawer" : "popover");
  const readOnly = $derived(get().react === undefined && get().unreact === undefined);
  const markers = $derived(
    Array.filterMap(groups, (group) =>
      pipe(
        Option.fromNullable(markerPositions.get(group.key)),
        Option.map((position) => ({ group, position })),
      ),
    ),
  );

  provideTextReactionResolution(() => ({ orphanedKeys }));

  const syncActive = () => controller?.setActive(openKey ?? selectionTargetKey);

  const closeReactions = () => {
    openKey = null;
    syncActive();
  };

  const setSelectionTarget = (key: string | null) => {
    selectionTargetKey = key;
    syncActive();
  };

  const openReactions = (key: string, anchor: OpenAnchor) => {
    if (key === openKey) {
      closeReactions();
      return;
    }

    openKey = key;
    lastOpenKey = key;
    openAnchor = anchor;
    syncActive();
  };

  const anchorRectCache: { rect: DOMRect | null } = { rect: null };

  const freshOpenAnchorRect = () => {
    const key = lastOpenKey;
    if (key === null || openAnchor === null) return null;

    if (openAnchor.source === "marker") {
      const position = markerPositions.get(key);
      if (position === undefined || markerLayer === null) return null;

      const { left, top, width, height } = markerClientBox(
        position.box,
        markerLayer.getBoundingClientRect(),
      );

      return new DOMRect(left, top, width, height);
    }

    const { point } = openAnchor;

    return pipe(
      Option.fromNullable(controller),
      Option.flatMap((current) => rectNearest(current.rectsFor(key), point)),
      Option.getOrElse(
        () => resolvedRange(controller?.resolved ?? [], key)?.getBoundingClientRect() ?? null,
      ),
    );
  };

  const openAnchorRect = () => {
    const fresh = freshOpenAnchorRect();
    if (fresh !== null) anchorRectCache.rect = fresh;

    return anchorRectCache.rect;
  };

  const measureMarkers = () => {
    const current = controller;
    if (current === null || container === null || markerLayer === null) {
      markerPositions = new Map();
      return;
    }

    const origin = markerLayer.getBoundingClientRect();
    const bounds = container.getBoundingClientRect();
    const maxRight = Math.min(
      bounds.right + TEXT_REACTION_MARKER_GUTTER_PX,
      container.ownerDocument.documentElement.clientWidth - TEXT_REACTION_MARKER_GAP_PX,
    );
    const initial: MarkerPlacementState = { positions: [], obstacles: markerObstacles(container) };
    const placed = Array.reduce(current.resolved, initial, (state, { key }) =>
      pipe(
        Option.fromNullable(groups.find((group) => group.key === key)),
        Option.flatMap((group) =>
          placeMarker({
            rects: current.rectsFor(key),
            obstacles: state.obstacles,
            origin,
            bounds,
            maxRight,
            width: estimateMarkerWidth(selectMarkerEmojis(group.rows)),
          }),
        ),
        Option.match({
          onNone: () => state,
          onSome: (position) => ({
            positions: Array.append(state.positions, [key, position] as const),
            obstacles: Array.append(state.obstacles, markerClientBox(position.box, origin)),
          }),
        }),
      ),
    );

    markerPositions = new Map(placed.positions);
  };

  const syncResolved = (resolved: readonly ResolvedAnchorHighlight[]) => {
    measureMarkers();
    resolvedKeys = new Set(Array.map(resolved, ({ key }) => key));
    if (openKey !== null && resolvedRange(resolved, openKey) === null) closeReactions();
  };

  const hitGroupKey = (event: MouseEvent) =>
    pipe(
      Option.fromNullable(controller?.hitTest(event.clientX, event.clientY)),
      Option.filter((key) => groupKeys.has(key)),
      Option.getOrNull,
    );

  const onpointermove = (event: PointerEvent) => {
    if (event.pointerType === "touch" || !(event.currentTarget instanceof HTMLElement)) return;

    event.currentTarget.style.cursor = hitGroupKey(event) === null ? "" : "pointer";
  };

  const onpointerleave = (event: PointerEvent) => {
    if (event.currentTarget instanceof HTMLElement) event.currentTarget.style.cursor = "";
  };

  const onclick = (event: MouseEvent) => {
    if (!(event.currentTarget instanceof HTMLElement)) return;
    if (hasTextSelection(event.currentTarget)) return;
    if (event.target instanceof Element && event.target.closest(INTERACTIVE_TAP_TARGETS)) return;

    const key = hitGroupKey(event);
    if (key === null) closeReactions();
    else openReactions(key, { source: "text", point: { x: event.clientX, y: event.clientY } });
  };

  const ownsTarget = (target: EventTarget | null) =>
    target instanceof Node &&
    (container?.contains(target) === true || markerLayer?.contains(target) === true);

  const activateMarker = (key: string) => openReactions(key, { source: "marker" });

  const attachment: Attachment<HTMLElement> = (element) => {
    const createController =
      untrack(() => get().createController) ?? createAnchorHighlightController;
    const created = createController({
      container: element,
      onResolvedChange: syncResolved,
      onLayoutChange: measureMarkers,
    });

    container = element;
    controller = created;

    const unregisterSelectionBody = selectionAnchor?.registerContainer(element, {
      target: () => get().target ?? null,
      anchors: () => groups,
      setSelectionTarget,
      setPreview: created.setPreview,
    });

    element.addEventListener("pointermove", onpointermove);
    element.addEventListener("pointerleave", onpointerleave);
    element.addEventListener("click", onclick);

    return () => {
      element.removeEventListener("pointermove", onpointermove);
      element.removeEventListener("pointerleave", onpointerleave);
      element.removeEventListener("click", onclick);
      element.style.cursor = "";
      unregisterSelectionBody?.();
      selectionTargetKey = null;
      closeReactions();
      created.destroy();
      container = null;
      controller = null;
      resolvedKeys = null;
      markerPositions = new Map();
    };
  };

  const markerLayerAttachment: Attachment<HTMLElement> = (element) => {
    markerLayer = element;
    untrack(measureMarkers);

    return () => {
      markerLayer = null;
      markerPositions = new Map();
    };
  };

  $effect(() => {
    const current = controller;
    const next = entries;

    untrack(() => {
      if (current === null) return;

      current.setEntries(next);
      syncResolved(current.resolved);
    });
  });

  const addTransientEntry = (key: string, anchor: TextAnchor, ttlMs: number) => {
    const entry: AnchorHighlightEntry = { key, anchor };
    const remove = () => {
      clearTimeout(timer);
      transientEntries = Array.filter(transientEntries, (candidate) => candidate !== entry);
    };
    const timer = setTimeout(remove, ttlMs);

    transientEntries = Array.append(transientEntries, entry);
    return remove;
  };

  const react = (group: TextReactionGroup, emoji: string) => {
    const input = get();
    if (input.react === undefined || Option.isSome(viewerReaction(group, emoji))) return;

    input.react(emoji, group.anchor);
  };

  const unreact = (group: TextReactionGroup, emoji: string) => {
    const input = get();
    if (input.unreact === undefined || Option.isNone(viewerReaction(group, emoji))) return;

    input.unreact(emoji, group.anchor);
  };

  return {
    attachment,
    markerLayer: markerLayerAttachment,
    addTransientEntry,
    get id() {
      return get().id;
    },
    get viewerKey() {
      return get().viewerKey;
    },
    get presentation() {
      return get().presentation ?? "member";
    },
    get readOnly() {
      return readOnly;
    },
    get groups() {
      return groups;
    },
    get markers() {
      return markers;
    },
    get activeKey() {
      return openKey;
    },
    get open() {
      return open;
    },
    get lastOpen() {
      return lastOpen;
    },
    get surface() {
      return surface;
    },
    get openRect() {
      return openAnchorRect();
    },
    get orphanedKeys() {
      return orphanedKeys;
    },
    get container() {
      return container;
    },
    closeReactions,
    ownsTarget,
    activateMarker,
    react,
    unreact,
    flash: (key: string) => controller?.flash(key),
  };
};

export type AnchoredReactionSurface = ReturnType<typeof useAnchoredReactionSurface>;
