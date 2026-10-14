import type { Attachment } from "svelte/attachments";
import type { CirclesDraft } from "./circlesDraft.svelte";
import type { DragPoint } from "./dragScroll";
import type { DropTarget } from "./types";
import type { WorkbenchActions } from "./workbenchActions";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { pointerOutsideOfPreview } from "@atlaskit/pragmatic-drag-and-drop/element/pointer-outside-of-preview";
import { setCustomNativeDragPreview } from "@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe } from "effect";
import { mount, unmount, untrack } from "svelte";
import { prefersReducedMotion } from "svelte/motion";
import { MediaQuery } from "svelte/reactivity";
import { reorderSource } from "$lib/dnd/dropRule";
import ChannelDragPreview from "./ChannelDragPreview.svelte";
import { edgeScrollStep } from "./dragScroll";
import { acceptsDrop, dropKey } from "./dropTargets";

const CHANNEL_DRAG = Symbol("circles-channel-drag");

const SETTLE_MS = 200;

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

type DragData = Record<string | symbol, unknown>;

interface ChannelDrag {
  readonly ids: readonly string[];
  readonly dragged: ReadonlySet<string>;
}

interface LandingOptions {
  readonly ids: readonly string[];
  readonly target: DropTarget;
  readonly element: HTMLElement;
}

export interface WorkbenchDndOptions {
  readonly draft: CirclesDraft;
  readonly actions: WorkbenchActions;
  readonly allowed: () => boolean;
}

const settle = (element: HTMLElement) => {
  if (prefersReducedMotion.current) return;

  element.animate([{ transform: "scale(0.98)" }, { transform: "none" }], {
    duration: SETTLE_MS,
    easing: EASE_OUT,
  });
};

export class WorkbenchDnd {
  readonly #draft: CirclesDraft;
  readonly #actions: WorkbenchActions;
  readonly #allowed: () => boolean;
  readonly #session = Symbol("circles-drag-session");
  readonly #finePointer = new MediaQuery("pointer: fine");

  #drag = $state.raw<ChannelDrag | null>(null);
  #over = $state.raw<string | null>(null);

  readonly #enabled = $derived.by(() => this.#allowed() && this.#finePointer.current);

  constructor({ draft, actions, allowed }: WorkbenchDndOptions) {
    this.#draft = draft;
    this.#actions = actions;
    this.#allowed = allowed;

    $effect(() =>
      untrack(() =>
        monitorForElements({
          canMonitor: ({ source }) => this.#owns(source.data),
          onDrop: () => {
            this.#drag = null;
            this.#over = null;
          },
        }),
      ),
    );
  }

  get enabled() {
    return this.#enabled;
  }

  isDragged = (id: string) => this.#drag?.dragged.has(id) === true;

  isOver = (key: string) => this.#over === key;

  row =
    (channelId: () => string): Attachment<HTMLElement> =>
    (element) =>
      untrack(() =>
        combine(
          reorderSource(element),
          draggable({
            element,
            getInitialData: () => ({ [CHANNEL_DRAG]: this.#session }),
            onGenerateDragPreview: ({ nativeSetDragImage }) => {
              const label = this.#previewLabel(this.#idsFor(channelId()));

              setCustomNativeDragPreview({
                nativeSetDragImage,
                getOffset: pointerOutsideOfPreview({ x: "12px", y: "8px" }),
                render: ({ container }) => {
                  const preview = mount(ChannelDragPreview, {
                    target: container,
                    props: { label },
                  });

                  return () => {
                    void unmount(preview);
                  };
                },
              });
            },
            onDragStart: () => {
              const ids = this.#idsFor(channelId());

              this.#drag = { ids, dragged: new Set(ids) };
            },
          }),
        ),
      );

  target =
    (target: () => Option.Option<DropTarget>): Attachment<HTMLElement> =>
    (element) =>
      untrack(() =>
        dropTargetForElements({
          element,
          canDrop: ({ source }) =>
            this.#owns(source.data) && Option.exists(target(), this.#accepts),
          onDragEnter: () => {
            this.#over = Option.getOrNull(Option.map(target(), dropKey));
          },
          onDragLeave: () => {
            if (Option.exists(target(), (left) => this.#over === dropKey(left))) this.#over = null;
          },
          onDrop: () => {
            this.#over = null;
            Option.map(
              Option.all({ drag: Option.fromNullable(this.#drag), to: target() }),
              ({ drag, to }) => this.#land({ ids: drag.ids, target: to, element }),
            );
          },
        }),
      );

  autoScroll: Attachment<HTMLElement> = (element) =>
    untrack(() => {
      const scroll = { frame: 0, point: { x: 0, y: 0 }, bounds: element.getBoundingClientRect() };

      const step = () => {
        element.scrollTop += edgeScrollStep(scroll.bounds, scroll.point);
        scroll.frame = requestAnimationFrame(step);
      };

      const stop = () => cancelAnimationFrame(scroll.frame);

      const follow = (point: DragPoint) => {
        scroll.point = point;
      };

      return combine(
        monitorForElements({
          canMonitor: ({ source }) => this.#owns(source.data),
          onDragStart: ({ location }) => {
            stop();
            scroll.bounds = element.getBoundingClientRect();
            follow({ x: location.current.input.clientX, y: location.current.input.clientY });
            scroll.frame = requestAnimationFrame(step);
          },
          onDrag: ({ location }) =>
            follow({ x: location.current.input.clientX, y: location.current.input.clientY }),
          onDrop: stop,
        }),
        stop,
      );
    });

  #owns = (data: DragData) => data[CHANNEL_DRAG] === this.#session;

  #accepts = (target: DropTarget) =>
    this.#drag !== null && acceptsDrop(this.#draft, target, this.#drag.ids);

  #idsFor = (id: string) =>
    this.#draft.selection.has(id) ? Array.fromIterable(this.#draft.selection.selected) : [id];

  #previewLabel = (ids: readonly string[]) =>
    pipe(
      Array.head(ids),
      Option.filter(() => ids.length === 1),
      Option.match({
        onNone: () => m.chat_import_count_channels({ count: ids.length }),
        onSome: this.#actions.channelName,
      }),
    );

  #land = ({ ids, target, element }: LandingOptions) => {
    if (!this.#actions.drop(ids, target)) return;

    this.#draft.selection.clear();
    settle(element);
  };
}
