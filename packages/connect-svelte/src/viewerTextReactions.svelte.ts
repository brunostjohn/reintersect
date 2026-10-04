import type { AnchorHighlightController } from "@reintersect/tiptap-svelte/anchorHighlights";
import type {
  MarkerBox,
  TextReactionMarkerPosition,
} from "@reintersect/tiptap-svelte/textReactionMarkers";
import type { Attachment } from "svelte/attachments";
import type { ViewTextReactionGroup } from "./types";
import { createAnchorHighlightController } from "@reintersect/tiptap-svelte/anchorHighlights";
import {
  estimateMarkerWidth,
  markerClientBox,
  placeMarker,
  selectMarkerEmojis,
  TEXT_REACTION_MARKER_GAP_PX,
  TEXT_REACTION_MARKER_GUTTER_PX,
} from "@reintersect/tiptap-svelte/textReactionMarkers";
import { Array, Option, pipe } from "effect";
import { untrack } from "svelte";
import { textReactionGroup } from "./viewerNodeData";

const TEXT_OBSTACLE_INSET_RATIO = 0.15;

const BLOCK_OBSTACLE_SELECTOR = "[data-quote], pre, figure, img, video, table, hr"; // i18n-ignore: CSS selector

const visibleBox = (box: MarkerBox) =>
  Option.liftPredicate(box, ({ width, height }) => width > 0 && height > 0);

const textObstacles = (container: HTMLElement) => {
  const range = container.ownerDocument.createRange();
  if (typeof range.getClientRects !== "function") return [];

  const nodes = Array.unfold(
    container.ownerDocument.createTreeWalker(container, NodeFilter.SHOW_TEXT),
    (walker) =>
      Option.map(Option.fromNullable(walker.nextNode()), (node) => [node, walker] as const),
  );

  return Array.flatMap(nodes, (node) => {
    range.selectNodeContents(node);

    return Array.filterMap(Array.fromIterable(range.getClientRects()), (rect) => {
      const inset = rect.height * TEXT_OBSTACLE_INSET_RATIO;

      return visibleBox({
        left: rect.left,
        top: rect.top + inset,
        width: rect.width,
        height: rect.height - inset * 2,
      });
    });
  });
};

const blockObstacles = (container: HTMLElement) =>
  Array.filterMap(
    Array.fromIterable(container.querySelectorAll(BLOCK_OBSTACLE_SELECTOR)),
    (element) => {
      const { left, top, width, height } = element.getBoundingClientRect();

      return visibleBox({ left, top, width, height });
    },
  );

interface MarkerPlacements {
  readonly positions: ReadonlyArray<readonly [string, TextReactionMarkerPosition]>;
  readonly obstacles: ReadonlyArray<MarkerBox>;
}

export const useViewerTextReactions = (read: () => ReadonlyArray<ViewTextReactionGroup>) => {
  let container = $state.raw<HTMLElement | null>(null);
  let layer = $state.raw<HTMLElement | null>(null);
  let controller = $state.raw<AnchorHighlightController | null>(null);
  let positions = $state.raw<ReadonlyMap<string, TextReactionMarkerPosition>>(new Map());
  let activeKey = $state<string | null>(null);
  let shownKey = $state<string | null>(null);

  const groups = $derived(Array.map(read(), textReactionGroup));
  const shown = $derived(
    pipe(
      Option.fromNullable(shownKey),
      Option.flatMap((key) => Array.findFirst(read(), (group) => group.key === key)),
      Option.getOrUndefined,
    ),
  );
  const markers = $derived(
    Array.filterMap(groups, (group) =>
      Option.map(Option.fromNullable(positions.get(group.key)), (position) => ({
        group,
        position,
      })),
    ),
  );

  const measure = () => {
    const current = controller;
    if (current === null || container === null || layer === null) {
      positions = new Map();
      return;
    }

    const origin = layer.getBoundingClientRect();
    const bounds = container.getBoundingClientRect();
    const maxRight = Math.min(
      bounds.right + TEXT_REACTION_MARKER_GUTTER_PX,
      container.ownerDocument.documentElement.clientWidth - TEXT_REACTION_MARKER_GAP_PX,
    );
    const initial: MarkerPlacements = {
      positions: [],
      obstacles: [...textObstacles(container), ...blockObstacles(container)],
    };
    const placed = Array.reduce(current.resolved, initial, (state, { key }) =>
      pipe(
        Array.findFirst(groups, (group) => group.key === key),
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

    positions = new Map(placed.positions);
  };

  const attachment: Attachment<HTMLElement> = (element) => {
    const created = createAnchorHighlightController({
      container: element,
      onResolvedChange: measure,
      onLayoutChange: measure,
    });

    container = element;
    controller = created;

    return () => {
      created.destroy();
      container = null;
      controller = null;
      positions = new Map();
    };
  };

  const markerLayer: Attachment<HTMLElement> = (element) => {
    layer = element;
    untrack(measure);

    return () => {
      layer = null;
      positions = new Map();
    };
  };

  $effect(() => {
    const current = controller;
    const entries = Array.map(groups, ({ key, anchor }) => ({ key, anchor }));

    untrack(() => {
      if (current === null) return;

      current.setEntries(entries);
      measure();
    });
  });

  const toggle = (key: string) => {
    activeKey = activeKey === key ? null : key;
    shownKey = activeKey ?? shownKey;
    controller?.setActive(activeKey);
  };

  const close = () => {
    activeKey = null;
    controller?.setActive(null);
  };

  const ownsTarget = (target: EventTarget | null) =>
    target instanceof Node && layer?.contains(target) === true;

  const markerAnchor = {
    get contextElement() {
      return layer ?? undefined;
    },
    getBoundingClientRect: () => {
      const position = shownKey === null ? undefined : positions.get(shownKey);
      if (position === undefined || layer === null) return new DOMRect();

      const { left, top, width, height } = markerClientBox(
        position.box,
        layer.getBoundingClientRect(),
      );

      return new DOMRect(left, top, width, height);
    },
  };

  return {
    attachment,
    markerLayer,
    toggle,
    close,
    ownsTarget,
    markerAnchor,
    get markers() {
      return markers;
    },
    get activeKey() {
      return activeKey;
    },
    get open() {
      return activeKey !== null;
    },
    get shown() {
      return shown;
    },
  };
};

export type ViewerTextReactions = ReturnType<typeof useViewerTextReactions>;
