import { acceptDrag, acceptsDrag } from "./dropRule";

export interface RowBounds {
  readonly top: number;
  readonly bottom: number;
}

export interface ReorderGapsOptions {
  readonly active: () => boolean;
  readonly bounds: () => ReadonlyArray<RowBounds>;
  readonly ondrop: () => void;
}

export const reorderGaps =
  ({ active, bounds, ondrop }: ReorderGapsOptions) =>
  (element: HTMLElement) => {
    const inGap = (event: DragEvent) => {
      if (!active() || event.target !== element) return false;

      const rows = bounds();

      return (
        rows.some(({ top }) => top <= event.clientY) &&
        rows.some(({ bottom }) => bottom >= event.clientY)
      );
    };

    const over = (event: DragEvent) => {
      if (inGap(event)) acceptDrag(event, "reorder");
    };

    const drop = (event: DragEvent) => {
      if (!(inGap(event) && acceptsDrag(event, "reorder"))) return;

      event.preventDefault();
      ondrop();
    };

    element.addEventListener("dragenter", over);
    element.addEventListener("dragover", over);
    element.addEventListener("drop", drop);

    return () => {
      element.removeEventListener("dragenter", over);
      element.removeEventListener("dragover", over);
      element.removeEventListener("drop", drop);
    };
  };
