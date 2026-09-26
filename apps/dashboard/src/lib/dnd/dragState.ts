import type { DropPosition } from "./sortable";

export interface DragState<Position = DropPosition> {
  readonly draggedId: string;
  readonly targetId: string | null;
  readonly dropPosition: Position | null;
  readonly held: boolean;
}

export type DragInput = "html5" | "pointer" | "keyboard";

export interface DragOverOptions<Position = DropPosition> {
  readonly targetContainer: string | null;
  readonly dropPosition: Position | null;
  readonly dragInput: DragInput | null | undefined;
}

export const beginDrag = <Position = DropPosition>(
  drag: DragState<Position> | null,
  draggedId: string,
): DragState<Position> =>
  drag !== null && !drag.held && drag.draggedId === draggedId
    ? drag
    : { draggedId, targetId: null, dropPosition: null, held: false };

export const trackDragOver = <State extends DragState<unknown>>(
  drag: State | null,
  { targetContainer, dropPosition, dragInput }: DragOverOptions<NonNullable<State["dropPosition"]>>,
): State | null => {
  if (drag === null || drag.held || targetContainer === null || dropPosition === null) return drag;

  if (targetContainer === drag.draggedId) {
    if (dragInput !== "keyboard" || drag.targetId === null) return drag;

    return { ...drag, targetId: null, dropPosition: null };
  }

  if (drag.targetId === targetContainer && drag.dropPosition === dropPosition) return drag;

  return { ...drag, targetId: targetContainer, dropPosition };
};

export const holdDrag = <State extends DragState<unknown>>(drag: State, pending: boolean) =>
  pending ? { ...drag, held: true } : null;

export const endDrag = <State extends DragState<unknown>>(drag: State | null) =>
  drag?.held ? drag : null;
