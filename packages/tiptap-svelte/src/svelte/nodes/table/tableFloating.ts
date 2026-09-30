import type { Editor } from "@tiptap/core";
import {
  autoUpdate,
  computePosition,
  flip,
  hide,
  type Middleware,
  offset,
  type Placement,
  type ReferenceElement,
  shift,
  size,
} from "@floating-ui/dom";
import { Option } from "effect";
import { tableAtSelection } from "./limits.ts";
import { tableElementAt } from "./tableBarStatus.ts";

const TABLE_BAR_GAP_PX = 6;
const VIEWPORT_PADDING_PX = 8;

interface FloatingOptions {
  readonly reference: ReferenceElement;
  readonly floating: HTMLElement;
  readonly placement: Placement;
  readonly middleware: ReadonlyArray<Middleware>;
}

const placeFloating =
  ({ reference, floating, placement, middleware }: FloatingOptions) =>
  () => {
    void computePosition(reference, floating, {
      strategy: "fixed",
      placement,
      middleware: [...middleware, hide()],
    }).then(({ x, y, middlewareData }) => {
      Object.assign(floating.style, {
        left: `${x}px`,
        top: `${y}px`,
        visibility: middlewareData.hide?.referenceHidden ? "hidden" : "visible",
      });
    });
  };

const selectedTableRect = (editor: Editor) =>
  tableAtSelection(editor.state).pipe(
    Option.flatMap(({ pos }) => tableElementAt(editor, pos)),
    Option.match({
      onNone: () => new DOMRect(),
      onSome: (element) => element.getBoundingClientRect(),
    }),
  );

export const followSelectedTable = (editor: Editor) => (floating: HTMLElement) => {
  const reference = {
    contextElement: editor.view.dom,
    getBoundingClientRect: () => selectedTableRect(editor),
  };
  const update = placeFloating({
    reference,
    floating,
    placement: "top-start",
    middleware: [
      offset(TABLE_BAR_GAP_PX),
      flip({ padding: VIEWPORT_PADDING_PX }),
      shift({ crossAxis: true, padding: VIEWPORT_PADDING_PX }),
    ],
  });
  const stopAutoUpdate = autoUpdate(reference, floating, update);

  editor.on("transaction", update);

  return () => {
    stopAutoUpdate();
    editor.off("transaction", update);
  };
};

export const coverElement = (reference: HTMLElement) => (floating: HTMLElement) =>
  autoUpdate(
    reference,
    floating,
    placeFloating({
      reference,
      floating,
      placement: "bottom-start",
      middleware: [
        offset(({ rects }) => -rects.reference.height),
        size({
          apply: ({ rects, elements }) => {
            Object.assign(elements.floating.style, {
              width: `${rects.reference.width}px`,
              height: `${rects.reference.height}px`,
            });
          },
        }),
      ],
    }),
  );
