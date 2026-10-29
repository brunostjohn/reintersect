import { Array } from "effect";

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

const REINTERSECT_MARK_VIEW_BOX = "0 0 342 369";

const REINTERSECT_MARK_DOT_RADIUS = "34.2";

const REINTERSECT_MARK_DOTS: ReadonlyArray<readonly [number, number]> = [
  [171, 34.17],
  [34.2, 109.33],
  [307.8, 109.33],
  [171, 184.5],
  [102.6, 222.08],
  [239.4, 222.08],
  [34.2, 259.67],
  [171, 259.67],
  [307.8, 259.67],
  [171, 334.83],
];

const markDot = ([cx, cy]: readonly [number, number]) => {
  const dot = document.createElementNS(SVG_NAMESPACE, "circle");

  dot.setAttribute("cx", String(cx));
  dot.setAttribute("cy", String(cy));
  dot.setAttribute("r", REINTERSECT_MARK_DOT_RADIUS);
  dot.setAttribute("fill", "currentColor");

  return dot;
};

export const reintersectMarkElement = (className: string) => {
  const mark = document.createElementNS(SVG_NAMESPACE, "svg");

  mark.setAttribute("viewBox", REINTERSECT_MARK_VIEW_BOX);
  mark.setAttribute("class", className);
  mark.setAttribute("aria-hidden", "true");
  mark.setAttribute("focusable", "false");
  mark.append(...Array.map(REINTERSECT_MARK_DOTS, markDot));

  return mark;
};
