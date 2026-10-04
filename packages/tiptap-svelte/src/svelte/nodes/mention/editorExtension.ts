import type { SuggestionProps } from "@tiptap/suggestion";
import type { Contexts } from "#lib/svelte/index.ts";
import { autoUpdate, type VirtualElement } from "@floating-ui/dom";
import { Mention as MentionBase } from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import { SvelteRenderer } from "#lib/svelte/svelteRenderer.svelte.ts";
import {
  consumeSuggestionKeydown,
  fallbackClientRect,
  getSuggestionAppendTarget,
  updateFloatingPosition,
} from "#svelte/editor/suggestions/floatingPosition.ts";
import Suggestion from "#svelte/nodes/mention/Suggestion.svelte";
import MentionComponent from "./Component.svelte";
import { reintersectMentionInputRule } from "./reintersectInputRule.ts";

export const EditorMention = createSvelteNode(MentionBase)({
  component: MentionComponent,
  addOptions() {
    const parentOptions = this.parent?.();

    return {
      ...(parentOptions ?? {}),
      // Default so `Mention.configure({ contexts })` from a preset is forwarded
      // into both the node view and the suggestion popup (where it carries the
      // mention adapter context). Overridden by the configured value.
      contexts: parentOptions?.contexts ?? new Map(),
      // The base passes the configured `contexts` map (from
      // `Mention.configure({ contexts })`) straight into this factory, so the
      // popup can read the mention adapter context. `parentOptions` is the
      // isomorphic base's options and never carries contexts.
      renderSuggestion(contexts: Contexts) {
        let component: SvelteRenderer<SuggestionProps, typeof Suggestion> | null = null;
        let element: HTMLElement | null = null;
        let cleanupAutoUpdate: (() => void) | null = null;
        let currentClientRect: (() => DOMRect | null) | null = null;
        let reference: VirtualElement | null = null;

        return {
          onStart: (props) => {
            element = document.createElement("div");

            component = new SvelteRenderer<SuggestionProps>(Suggestion, {
              context: contexts,
              props,
              element,
            });

            if (!props.clientRect) {
              return;
            }

            element.style.position = "fixed";
            element.style.width = "max-content";

            getSuggestionAppendTarget(props.editor).appendChild(element);
            currentClientRect = props.clientRect;
            reference = {
              contextElement: props.editor.view.dom,
              getBoundingClientRect: () => currentClientRect?.() ?? fallbackClientRect(),
            };
            const activeReference = reference;
            const activeElement = element;
            cleanupAutoUpdate = autoUpdate(activeReference, activeElement, () => {
              updateFloatingPosition(activeReference, activeElement);
            });
            updateFloatingPosition(activeReference, activeElement);
          },
          onUpdate: (props) => {
            component?.updateProps(props);
            currentClientRect = props.clientRect ?? null;

            if (!(props.clientRect && element && reference)) {
              return;
            }

            updateFloatingPosition(reference, element);
          },
          onKeyDown: (props) => {
            if (props.event.key === "Escape") {
              component?.destroy();
              cleanupAutoUpdate?.();
              element?.remove();

              cleanupAutoUpdate = null;
              element = null;
              component = null;

              return consumeSuggestionKeydown(props, true);
            }

            return consumeSuggestionKeydown(
              props,
              component?.component.onKeyDown?.(props) ?? false,
            );
          },
          onExit: () => {
            component?.destroy();
            cleanupAutoUpdate?.();
            element?.remove();

            cleanupAutoUpdate = null;
            element = null;
            component = null;
          },
        };
      },
    };
  },
}).extend({
  addInputRules() {
    return [
      ...(this.parent?.() ?? []),
      reintersectMentionInputRule(this.options.contexts ?? new Map()),
    ];
  },
});
