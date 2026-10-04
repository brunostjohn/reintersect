import type { MarkerBox } from "@reintersect/tiptap-svelte/textReactionMarkers";
import { Array, Number, Option, Order, pipe } from "effect";

export interface OpenPoint {
  x: number;
  y: number;
}

const TEXT_OBSTACLE_INSET_RATIO = 0.15;

const BLOCK_OBSTACLE_SELECTOR = "[data-quote], pre, figure, img, video, table, hr"; // i18n-ignore: CSS selector

const textNodes = (container: HTMLElement) =>
  Array.unfold(
    container.ownerDocument.createTreeWalker(container, NodeFilter.SHOW_TEXT),
    (walker) =>
      pipe(
        Option.fromNullable(walker.nextNode()),
        Option.map((node) => [node, walker] as const),
      ),
  );

const textObstacles = (container: HTMLElement): readonly MarkerBox[] => {
  const range = container.ownerDocument.createRange();
  if (typeof range.getClientRects !== "function") return [];

  return Array.flatMap(textNodes(container), (node) => {
    range.selectNodeContents(node);

    return Array.filterMap(Array.fromIterable(range.getClientRects()), (rect) => {
      const inset = rect.height * TEXT_OBSTACLE_INSET_RATIO;

      return Option.liftPredicate(
        {
          left: rect.left,
          top: rect.top + inset,
          width: rect.width,
          height: rect.height - inset * 2,
        },
        () => rect.width > 0 && rect.height > 0,
      );
    });
  });
};

const blockObstacles = (container: HTMLElement): readonly MarkerBox[] =>
  Array.filterMap(
    Array.fromIterable(container.querySelectorAll(BLOCK_OBSTACLE_SELECTOR)),
    (element) => {
      const rect = element.getBoundingClientRect();

      return Option.liftPredicate(
        { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        () => rect.width > 0 && rect.height > 0,
      );
    },
  );

export const markerObstacles = (container: HTMLElement): readonly MarkerBox[] => [
  ...textObstacles(container),
  ...blockObstacles(container),
];

const distanceToRect = (rect: DOMRect, point: OpenPoint) =>
  Math.max(rect.top - point.y, 0, point.y - rect.bottom) +
  Math.max(rect.left - point.x, 0, point.x - rect.right);

export const rectNearest = (rects: readonly DOMRect[], point: OpenPoint) =>
  Array.head(
    Array.sort(
      rects,
      Order.mapInput(Number.Order, (rect: DOMRect) => distanceToRect(rect, point)),
    ),
  );
