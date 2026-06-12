import type { SuggestionProps } from "@tiptap/suggestion";
import { computePosition, flip, shift } from "@floating-ui/dom";
import { type Editor, posToDOMRect } from "@tiptap/core";
import { Mention as MentionBase } from "@/isomorphic";
import { createSvelteNode } from "@/lib/svelte";
import { SvelteRenderer } from "@/lib/svelte/svelteRenderer.svelte";
import { getSuggestionAppendTarget } from "@/svelte/editor/suggestions/floatingPosition";
import Suggestion from "@/svelte/nodes/mention/Suggestion.svelte";
import MentionComponent from "./Component.svelte";

const updatePosition = (editor: Editor, element: HTMLElement) => {
  const virtualElement = {
    getBoundingClientRect: () =>
      posToDOMRect(editor.view, editor.state.selection.from, editor.state.selection.to),
  };

  const _ = computePosition(virtualElement, element, {
    placement: "bottom-start",
    strategy: "absolute",
    middleware: [shift(), flip()],
  }).then(({ x, y, strategy }) => {
    element.style.width = "max-content";
    element.style.position = strategy;
    element.style.left = `${x}px`;
    element.style.top = `${y}px`;
  });
};

export const Mention = createSvelteNode(MentionBase)({
  component: MentionComponent,
  addOptions() {
    const parentOptions = this.parent?.();

    return {
      ...(parentOptions ?? {}),
      renderSuggestion() {
        let component: SvelteRenderer<SuggestionProps, typeof Suggestion> | null = null;
        let element: HTMLElement | null = null;

        return {
          onStart: (props) => {
            element = document.createElement("div");

            component = new SvelteRenderer<SuggestionProps>(Suggestion, {
              context: parentOptions?.contexts ?? new Map(),
              props,
              element,
            });

            if (!props.clientRect) {
              return;
            }

            element.style.position = "absolute";

            getSuggestionAppendTarget(props.editor).appendChild(element);

            updatePosition(props.editor, element);
          },
          onUpdate: (props) => {
            component?.updateProps(props);

            if (!(props.clientRect && element)) {
              return;
            }

            updatePosition(props.editor, element);
          },
          onKeyDown: (props) => {
            if (props.event.key === "Escape") {
              component?.destroy();
              element?.remove();

              element = null;
              component = null;

              return true;
            }

            return component?.component.onKeyDown?.(props) ?? false;
          },
          onExit: () => {
            component?.destroy();
            element?.remove();

            element = null;
            component = null;
          },
        };
      },
    };
  },
});
