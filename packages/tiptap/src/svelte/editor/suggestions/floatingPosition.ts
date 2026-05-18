import { computePosition, flip, offset, shift, type VirtualElement } from "@floating-ui/dom";

export const fallbackClientRect = (): DOMRect =>
  ({
    bottom: 0,
    height: 0,
    left: 0,
    right: 0,
    top: 0,
    width: 0,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  }) as DOMRect;

export const updateFloatingPosition = (reference: VirtualElement, floatingElement: HTMLElement) => {
  const _ = computePosition(reference, floatingElement, {
    middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 })],
    placement: "bottom-start",
    strategy: "fixed",
  }).then(({ strategy, x, y }) => {
    Object.assign(floatingElement.style, {
      left: `${x}px`,
      position: strategy,
      top: `${y}px`,
      width: "max-content",
      zIndex: "50",
    });
  });
};
