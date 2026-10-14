import type { DragLocationHistory } from "@atlaskit/pragmatic-drag-and-drop/types";
import type { Attachment } from "svelte/attachments";
import type { SidebarSectionMoveVia } from "$lib/analytics/types";
import type { SidebarMoveDirection, SidebarSectionKey } from "$lib/preferences/types";
import type { SectionDragPreview } from "./sectionSlots.ts";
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
import { m } from "@reintersect/copy/messages";
import { Sidebar } from "@reintersect/ui";
import { Schema } from "effect";
import { mount, unmount, untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { analytics } from "$lib/analytics";
import { reorderSource } from "$lib/dnd/dropRule";
import { createRowMotion } from "$lib/dnd/rowMotion.svelte";
import { mergeSectionOrder, placeSection } from "$lib/preferences/sidebarLayout";
import { useSidebarLayout } from "$lib/preferences/sidebarLayout.svelte";
import { SidebarSectionKeySchema } from "$lib/preferences/types";
import SectionDragChip from "./SectionDragChip.svelte";
import { neighbourPlacement, previewMove, sameSectionOrder } from "./sectionSlots.ts";

type DragData = Record<string | symbol, unknown>;

export interface SidebarSectionDndOptions {
  readonly fold?: boolean;
  readonly preview?: SectionDragPreview;
}

const SECTION_DRAG = Symbol("sidebar-section-drag");

const isSectionKey = Schema.is(SidebarSectionKeySchema);

const isSectionDrag = (data: DragData) => data[SECTION_DRAG] === true;

export class SidebarSectionDnd {
  readonly #layout = useSidebarLayout();
  readonly #sidebar = Sidebar.useSidebar();
  readonly #fold: boolean;
  readonly #labels = new SvelteMap<SidebarSectionKey, string>();
  readonly #stored = $derived(this.#layout.order);
  #session = $state.raw<SectionDragPreview | null>(null);
  #folds = $state(0);
  #announcement = $state("");
  readonly #order = $derived(this.#session?.order ?? this.#stored);
  readonly #visible = $derived(this.#order.filter((key) => this.#labels.has(key)));
  readonly #motion = createRowMotion(() => this.#visible);

  constructor({ fold = true, preview }: SidebarSectionDndOptions = {}) {
    this.#fold = fold;
    this.#session =
      preview === undefined ? null : { key: preview.key, order: mergeSectionOrder(preview.order) };

    $effect(() =>
      untrack(() =>
        monitorForElements({
          canMonitor: ({ source }) => isSectionDrag(source.data),
          onDrag: ({ location }) => this.#follow(location),
          onDropTargetChange: ({ location }) => this.#follow(location),
          onDrop: ({ location }) => this.#drop(location),
        }),
      ),
    );
  }

  get order() {
    return this.#order;
  }

  get announcement() {
    return this.#announcement;
  }

  get dragEnabled() {
    return !this.#sidebar.isMobile;
  }

  get folded() {
    return this.#fold && this.#session !== null;
  }

  get folds() {
    return this.#folds;
  }

  get track() {
    return this.#motion.track;
  }

  canMove(key: SidebarSectionKey, direction: SidebarMoveDirection) {
    return neighbourPlacement({ visible: this.#visible, key, direction }) !== null;
  }

  move(key: SidebarSectionKey, direction: SidebarMoveDirection, via: SidebarSectionMoveVia) {
    const placement = neighbourPlacement({ visible: this.#visible, key, direction });
    const order = this.#stored;

    if (placement === null) return false;

    return this.#commit(key, placeSection({ order, key, ...placement }), via);
  }

  isDragSource(key: SidebarSectionKey) {
    return this.#session?.key === key;
  }

  #visibleOf(order: ReadonlyArray<SidebarSectionKey>) {
    return order.filter((key) => this.#labels.has(key));
  }

  #commit(
    key: SidebarSectionKey,
    next: ReadonlyArray<SidebarSectionKey>,
    via: SidebarSectionMoveVia,
  ) {
    const stored = this.#stored;

    if (sameSectionOrder(next, stored)) return false;

    const from = this.#visibleOf(stored).indexOf(key);
    const visibleNext = this.#visibleOf(next);
    const to = visibleNext.indexOf(key);

    this.#layout.setOrder(next);
    this.#announcement = m.sidebar_sections_moved({
      section: this.#labels.get(key) ?? "",
      position: to + 1,
      total: visibleNext.length,
    });
    analytics.capture("sidebar_section_moved", {
      section: key,
      from_position: from + 1,
      to_position: to + 1,
      via,
    });

    return true;
  }

  #follow(location: DragLocationHistory) {
    const session = this.#session;
    const [innermost] = location.current.dropTargets;

    if (session === null) return;
    if (innermost === undefined) {
      if (!sameSectionOrder(session.order, this.#stored)) {
        this.#session = { key: session.key, order: this.#stored };
      }
      return;
    }

    const target = innermost.data.sectionKey;
    const edge = extractClosestEdge(innermost.data);

    if (!isSectionKey(target) || (edge !== "top" && edge !== "bottom")) return;

    this.#session = previewMove({ preview: session, target, edge });
  }

  #drop(location: DragLocationHistory) {
    const session = this.#session;

    this.#session = null;
    if (session === null || location.current.dropTargets.length === 0) return;

    this.#commit(session.key, session.order, "drag");
  }

  list: Attachment<HTMLElement> = (element) =>
    untrack(() =>
      dropTargetForElements({ element, canDrop: ({ source }) => isSectionDrag(source.data) }),
    );

  section =
    (key: () => SidebarSectionKey, label: () => string): Attachment<HTMLElement> =>
    (element) => {
      const sectionKey = untrack(key);
      const text = label();

      untrack(() => this.#labels.set(sectionKey, text));

      const stopTargeting = untrack(() =>
        dropTargetForElements({
          element,
          canDrop: ({ source }) => isSectionDrag(source.data),
          getData: ({ input }) =>
            attachClosestEdge({ sectionKey }, { element, input, allowedEdges: ["top", "bottom"] }),
        }),
      );

      return () => {
        stopTargeting();
        this.#labels.delete(sectionKey);
      };
    };

  handle =
    (key: () => SidebarSectionKey): Attachment<HTMLElement> =>
    (element) => {
      if (!this.dragEnabled) return;

      return untrack(() =>
        combine(
          reorderSource(element),
          draggable({
            element,
            getInitialData: () => ({ [SECTION_DRAG]: true, sectionKey: key() }),
            onGenerateDragPreview: ({ nativeSetDragImage, location }) => {
              setCustomNativeDragPreview({
                nativeSetDragImage,
                getOffset: preserveOffsetOnSource({ element, input: location.current.input }),
                render: ({ container }) => {
                  const preview = mount(SectionDragChip, {
                    target: container,
                    props: {
                      label: this.#labels.get(key()) ?? "",
                      width: element.getBoundingClientRect().width,
                    },
                  });

                  return () => {
                    void unmount(preview);
                  };
                },
              });
            },
            onDragStart: () => {
              if (this.#fold) this.#folds += 1;
              this.#session = { key: key(), order: this.#stored };
            },
          }),
        ),
      );
    };
}
