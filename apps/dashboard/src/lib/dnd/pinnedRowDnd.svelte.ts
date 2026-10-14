import type { DragDropState } from "@thisux/sveltednd";
import type { Attachment } from "svelte/attachments";
import type { DragState } from "./dragState";
import type { ReorderIntent } from "./sortable";
import { Sidebar } from "@reintersect/ui";
import { attachDraggable, attachDroppable } from "@thisux/sveltednd";
import { beginDrag, endDrag, holdDrag, trackDragOver } from "./dragState";
import { reorderSource } from "./dropRule";
import { reorderGaps } from "./reorderGaps";
import { previewOrder, resolveDrop } from "./sortable";

export type PinMoveMethod = "drag" | "menu";

export interface PinnedRow<S> {
  readonly id: string;
  readonly position: string;
  readonly signal: S;
}

export interface PinReorderStore {
  isPending(id: string): boolean;
  reorder(intent: ReorderIntent, method: PinMoveMethod): void;
}

export interface PinnedRowDndOptions<S> {
  readonly rows: () => ReadonlyArray<PinnedRow<S>>;
  readonly pins: PinReorderStore;
  readonly handle: string;
}

export class PinnedRowDnd<S> {
  readonly #options: PinnedRowDndOptions<S>;
  readonly #sidebar = Sidebar.useSidebar();
  readonly #elements = new Set<HTMLElement>();
  #drag = $state.raw<DragState | null>(null);
  readonly #dragging = $derived(this.#drag !== null);
  readonly #rows = $derived.by(() => this.#options.rows());
  readonly #orderedRows = $derived.by(() => {
    const drag = this.#drag;

    if (drag === null) return this.#rows;

    return previewOrder({
      items: this.#rows,
      draggedId: drag.draggedId,
      targetId: drag.targetId,
      dropPosition: drag.dropPosition,
    });
  });

  constructor(options: PinnedRowDndOptions<S>) {
    this.#options = options;

    $effect(() => {
      const drag = this.#drag;

      if (drag === null || !drag.held || this.#options.pins.isPending(drag.draggedId)) return;

      this.#drag = null;
    });
  }

  get orderedRows() {
    return this.#orderedRows;
  }

  isDragSource(id: string) {
    const drag = this.#drag;

    return drag !== null && drag.draggedId === id && drag.targetId !== null;
  }

  #start = (state: DragDropState<PinnedRow<S>>) => {
    this.#drag = beginDrag(this.#drag, state.sourceContainer);
  };

  #over = (state: DragDropState<PinnedRow<S>>) => {
    this.#drag = trackDragOver(this.#drag, {
      targetContainer: state.targetContainer,
      dropPosition: state.dropPosition,
      dragInput: state.dragInput,
    });
  };

  #end = () => {
    this.#drag = endDrag(this.#drag);
  };

  #drop = () => {
    const drag = this.#drag;

    if (drag === null || drag.held) return;

    const intent = resolveDrop({
      items: this.#rows,
      draggedId: drag.draggedId,
      targetId: drag.targetId,
      dropPosition: drag.dropPosition,
    });

    if (intent !== null) this.#options.pins.reorder(intent, "drag");

    this.#drag = intent === null ? null : holdDrag(drag, this.#options.pins.isPending(intent.id));
  };

  source =
    (row: () => PinnedRow<S>): Attachment<HTMLElement> =>
    (element) => {
      element.querySelector("a[href]")?.setAttribute("draggable", "false");
      this.#elements.add(element);

      const unmark = reorderSource(element);
      const detach = attachDraggable<PinnedRow<S>>(() => ({
        container: row().id,
        dragData: row(),
        disabled: this.#sidebar.isMobile || this.#options.pins.isPending(row().id),
        handle: this.#options.handle,
        attributes: { draggingClass: "favourite-drag-session" },
        callbacks: { onDragStart: this.#start, onDragEnd: this.#end },
      }))(element);

      return () => {
        this.#elements.delete(element);
        unmark();
        detach?.();
      };
    };

  target = (row: () => PinnedRow<S>) =>
    attachDroppable(() => ({
      container: row().id,
      disabled: this.#sidebar.isMobile || !this.#dragging,
      callbacks: { onDragOver: this.#over, onDrop: this.#drop },
    }));

  gaps = reorderGaps({
    active: () => this.#dragging,
    bounds: () => Array.from(this.#elements, (element) => element.getBoundingClientRect()),
    ondrop: () => this.#drop(),
  });
}
