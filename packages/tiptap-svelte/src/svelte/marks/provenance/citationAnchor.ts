export const citationAnchor = (
  element: HTMLElement,
  pointer?: Pick<MouseEvent, "clientX" | "clientY">,
) => {
  const bounds = element.getBoundingClientRect();
  const lines = Array.from(element.getClientRects());
  const line = pointer
    ? lines.find((rect) => pointer.clientY >= rect.top && pointer.clientY <= rect.bottom)
    : lines[0];
  const x = (pointer?.clientX ?? line?.left ?? bounds.left) - bounds.left;
  const y = (line?.top ?? pointer?.clientY ?? bounds.top) - bounds.top;
  const height = line?.height ?? 0;

  return {
    contextElement: element,
    getBoundingClientRect: () => {
      const current = element.getBoundingClientRect();
      return new DOMRect(current.left + x, current.top + y, 0, height);
    },
  };
};
