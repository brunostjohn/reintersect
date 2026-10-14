import type { Attachment } from "svelte/attachments";
import type { ReorderIntent } from "$lib/dnd/sortable";
import type { PanelDragPreview, PanelTabEdge, PanelTabRow } from "./types.ts";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { preserveOffsetOnSource } from "@atlaskit/pragmatic-drag-and-drop/element/preserve-offset-on-source";
import { setCustomNativeDragPreview } from "@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview";
import {
  attachClosestEdge,
  extractClosestEdge,
} from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge";
import { mount, unmount, untrack } from "svelte";
import { reorderSource } from "$lib/dnd/dropRule";
import PanelTabDragImage from "./PanelTabDragImage.svelte";
import { previewTabs, resolveTabDrop } from "./panelTabOrder";

export interface PanelTabDndOptions {
  readonly conversationId: () => string | undefined;
  readonly tabs: () => ReadonlyArray<PanelTabRow>;
  readonly enabled: () => boolean;
  readonly onReorder: (intent: ReorderIntent) => void;
  readonly preview?: PanelDragPreview;
}

type DragData = Record<string | symbol, unknown>;

const PANEL_TAB_DRAG = Symbol("panel-tab-drag");

const tabIdOf = (data: DragData) => (typeof data.tabId === "string" ? data.tabId : null);

const horizontalEdge = (data: DragData): PanelTabEdge | null => {
  const edge = extractClosestEdge(data);

  return edge === "left" || edge === "right" ? edge : null;
};

interface DragSession extends PanelDragPreview {
  readonly settling: boolean;
}

const restingSession = (draggedId: string): DragSession => ({
  draggedId,
  targetId: draggedId,
  edge: "left",
  settling: false,
});

export class PanelTabDnd {
  readonly #options: PanelTabDndOptions;
  #session = $state.raw<DragSession | null>(null);
  readonly #orderedTabs = $derived.by(() => {
    const tabs = this.#options.tabs();
    const session = this.#session;

    if (session === null) return tabs;

    return previewTabs({
      tabs,
      draggedId: session.draggedId,
      targetId: session.targetId,
      edge: session.edge,
    });
  });

  constructor(options: PanelTabDndOptions) {
    this.#options = options;
    this.#session = options.preview === undefined ? null : { ...options.preview, settling: false };

    $effect.pre(() => {
      options.tabs();
      untrack(() => {
        if (this.#session?.settling === true) this.#session = null;
      });
    });
  }

  get orderedTabs() {
    return this.#orderedTabs;
  }

  get placeholderId() {
    const session = this.#session;

    return session === null || session.settling ? null : session.draggedId;
  }

  #ownsDrag(data: DragData) {
    return data[PANEL_TAB_DRAG] === true && data.conversationId === this.#options.conversationId();
  }

  #preview(targetId: string, data: DragData) {
    const session = this.#session;
    const edge = horizontalEdge(data);

    if (session === null || session.settling || edge === null) return;
    if (targetId === session.draggedId) return;

    const current = this.#orderedTabs;
    const next = previewTabs({ tabs: current, draggedId: session.draggedId, targetId, edge });

    if (next === current) return;

    this.#session = { draggedId: session.draggedId, targetId, edge, settling: false };
  }

  #rest() {
    const session = this.#session;

    if (session === null || session.settling || session.targetId === session.draggedId) return;

    this.#session = restingSession(session.draggedId);
  }

  #commit(dropped: boolean) {
    const session = this.#session;

    if (session === null || session.settling) return;

    const intent = dropped
      ? resolveTabDrop({
          tabs: this.#options.tabs(),
          sourceId: session.draggedId,
          targetId: session.targetId,
          edge: session.edge,
        })
      : null;

    if (intent === null) {
      this.#session = null;
      return;
    }

    this.#session = { ...session, settling: true };
    this.#options.onReorder(intent);
  }

  strip: Attachment<HTMLElement> = (element) =>
    untrack(() =>
      combine(
        dropTargetForElements({
          element,
          canDrop: ({ source }) => this.#ownsDrag(source.data),
        }),
        monitorForElements({
          canMonitor: ({ source }) => this.#ownsDrag(source.data),
          onDropTargetChange: ({ location }) => {
            if (location.current.dropTargets.length === 0) this.#rest();
          },
          onDrop: ({ location }) => this.#commit(location.current.dropTargets.length > 0),
        }),
      ),
    );

  tab =
    (tab: () => PanelTabRow): Attachment<HTMLElement> =>
    (element) =>
      untrack(() =>
        combine(
          reorderSource(element),
          draggable({
            element,
            canDrag: () => this.#options.enabled(),
            getInitialData: () => ({
              [PANEL_TAB_DRAG]: true,
              tabId: tab().id,
              conversationId: this.#options.conversationId(),
            }),
            onGenerateDragPreview: ({ nativeSetDragImage, location }) => {
              try {
                setCustomNativeDragPreview({
                  nativeSetDragImage,
                  getOffset: preserveOffsetOnSource({ element, input: location.current.input }),
                  render: ({ container }) => {
                    const image = mount(PanelTabDragImage, {
                      target: container,
                      props: { tab: tab(), width: element.getBoundingClientRect().width },
                    });

                    return () => {
                      void unmount(image);
                    };
                  },
                });
              } catch {
                return;
              }
            },
            onDragStart: () => {
              this.#session = restingSession(tab().id);
            },
          }),
          dropTargetForElements({
            element,
            canDrop: ({ source }) =>
              this.#ownsDrag(source.data) && tabIdOf(source.data) !== tab().id,
            getIsSticky: () => true,
            getData: ({ input }) =>
              attachClosestEdge(
                { tabId: tab().id },
                { element, input, allowedEdges: ["left", "right"] },
              ),
            onDragEnter: ({ self }) => this.#preview(tab().id, self.data),
            onDrag: ({ self }) => this.#preview(tab().id, self.data),
          }),
        ),
      );
}
