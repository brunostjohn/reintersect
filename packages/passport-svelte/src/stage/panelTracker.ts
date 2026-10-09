import type { Attachment } from "svelte/attachments";
import type { Point } from "#geometry/types.ts";
import type { PanelBox } from "./types";

export interface PanelTrackerOptions {
  readonly canvas: () => HTMLElement | null;
  readonly onChange: () => void;
}

interface PanelSlot {
  element: HTMLElement | null;
  box: PanelBox | null;
}

const layoutOrigin = (element: HTMLElement): Point => {
  const parent = element.offsetParent;

  if (!(parent instanceof HTMLElement)) return { x: element.offsetLeft, y: element.offsetTop };

  const origin = layoutOrigin(parent);

  return {
    x: origin.x + parent.clientLeft + element.offsetLeft,
    y: origin.y + parent.clientTop + element.offsetTop,
  };
};

const sameBox = (left: PanelBox | null, right: PanelBox) =>
  left !== null &&
  left.left === right.left &&
  left.top === right.top &&
  left.right === right.right &&
  left.bottom === right.bottom;

export const createPanelTracker = ({ canvas, onChange }: PanelTrackerOptions) => {
  const slot: PanelSlot = { element: null, box: null };

  const measure = () => {
    const { element } = slot;
    const surface = canvas();

    if (element === null || surface === null) return;
    if (element.offsetWidth === 0 && element.offsetHeight === 0) return;

    const at = layoutOrigin(element);
    const origin = layoutOrigin(surface);
    const left = at.x - origin.x;
    const top = at.y - origin.y;
    const box = {
      left,
      top,
      right: left + element.offsetWidth,
      bottom: top + element.offsetHeight,
    };

    if (sameBox(slot.box, box)) return;

    slot.box = box;
    onChange();
  };

  const attach: Attachment<HTMLElement> = (element) => {
    const observer = new ResizeObserver(() => {
      if (slot.element === element) measure();
    });

    slot.element = element;
    observer.observe(element);
    measure();

    return () => {
      observer.disconnect();

      if (slot.element === element) slot.element = null;
    };
  };

  return { attach, measure, box: () => slot.box };
};
