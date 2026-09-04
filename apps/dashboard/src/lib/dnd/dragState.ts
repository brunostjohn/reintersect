import type { DropPosition } from "./sortable";

export interface DragState {
  readonly draggedId: string;
  readonly targetId: string | null;
  readonly dropPosition: DropPosition | null;
  readonly held: boolean;
}

export type DragInput = "html5" | "pointer" | "keyboard";

export interface DragOverOptions {
  readonly targetContainer: string | null;
  readonly dropPosition: DropPosition | null;
  readonly dragInput: DragInput | null | undefined;
}

export const beginDrag = (drag: DragState | null, draggedId: string): DragState =>
  drag !== null && !drag.held && drag.draggedId === draggedId
    ? drag
    : { draggedId, targetId: null, dropPosition: null, held: false };

export const trackDragOver = (
  drag: DragState | null,
  { targetContainer, dropPosition, dragInput }: DragOverOptions,
) => {
  if (drag === null || drag.held || targetContainer === null || dropPosition === null) return drag;

  if (targetContainer === drag.draggedId) {
    if (dragInput !== "keyboard" || drag.targetId === null) return drag;

    return { ...drag, targetId: null, dropPosition: null };
  }

  if (drag.targetId === targetContainer && drag.dropPosition === dropPosition) return drag;

  return { ...drag, targetId: targetContainer, dropPosition };
};

export const holdDrag = (drag: DragState, pending: boolean) =>
  pending ? { ...drag, held: true } : null;

export const endDrag = (drag: DragState | null) => (drag?.held ? drag : null);
