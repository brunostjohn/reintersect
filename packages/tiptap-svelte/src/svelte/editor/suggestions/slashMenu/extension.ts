import type { Component, ComponentProps } from "svelte";
import { autoUpdate, type VirtualElement } from "@floating-ui/dom";
import { type Editor, Extension, type Range } from "@tiptap/core";
import Suggestion, { exitSuggestion } from "@tiptap/suggestion";
import Fuse from "fuse.js";
import { useSuggestionState } from "#svelte/editor/editorExtensions/index.ts";
import { SvelteRenderer } from "#svelte/SvelteRenderer.svelte.ts";
import {
  consumeSuggestionKeydown,
  fallbackClientRect,
  getSuggestionAppendTarget,
  updateFloatingPosition,
} from "../floatingPosition";
import { blocks } from "./blocks";
import SlashMenu from "./SlashMenu.svelte";

interface SlashMenuItem {
  title: string;
  description: string;
  icon: Component;
  command: (props: { editor: Editor; range: Range }) => void;
}

export const SlashCommandExtension = Extension.create({
  name: "SlashCommand",

  addProseMirrorPlugins() {
    return [
      Suggestion({
        char: "/",
        command: ({ editor, props, range }) => {
          props.command({ editor, range });
        },
        editor: this.editor,
        items: ({ query }) =>
          query.trim() === ""
            ? blocks
            : new Fuse(blocks, {
                includeScore: true,
                keys: ["title", { name: "alias", weight: 2 }],
              })
                .search(query)
                .sort(({ score: scoreA }, { score: scoreB }) => (scoreA ?? 0) - (scoreB ?? 0))
                .map(({ item }) => item),
        shouldShow: ({ editor }) => editor.isFocused,
        render: () => {
          const { editor } = this;
          const suggestionState = useSuggestionState();
          const suggestionId = `${editor.commands.getEditorId()}-slashmenu`;
          let renderer: SvelteRenderer<typeof SlashMenu, ComponentProps<typeof SlashMenu>> | null =
            null;
          let container: HTMLElement | null = null;
          let cleanupAutoUpdate: (() => void) | null = null;
          let currentClientRect: (() => DOMRect | null) | null = null;
          let currentItems: SlashMenuItem[] = [];
          let currentRange: Range = { from: 0, to: 0 };
          const reference: VirtualElement = {
            contextElement: editor.view.dom,
            getBoundingClientRect: () => currentClientRect?.() ?? fallbackClientRect(),
          };

          const dismissSuggestion = () => {
            if (container) {
              container.style.display = "none";
            }
            suggestionState.setIsOpen(suggestionId, false);
            exitSuggestion(editor.view);
          };

          const syncItems = (items: SlashMenuItem[]) => {
            currentItems = items;
            renderer?.updateProps({ items });
          };

          const syncRange = (range: Range) => {
            currentRange = range;
            renderer?.updateProps({ range });
          };

          return {
            onStart: (props) => {
              container = document.createElement("div");
              container.style.position = "fixed";
              container.style.width = "max-content";
              getSuggestionAppendTarget(editor).appendChild(container);

              renderer = new SvelteRenderer(SlashMenu, {
                element: container,
                context: new Map(),
                props: {
                  editor,
                  items: currentItems,
                  range: currentRange,
                  onNoResultsSelect: dismissSuggestion,
                },
              });

              syncItems(props.items);
              syncRange(props.range);
              suggestionState.attachSuggestion(suggestionId, true);

              if (!props.clientRect) {
                return;
              }

              currentClientRect = props.clientRect;
              cleanupAutoUpdate = autoUpdate(reference, container, () => {
                if (container) {
                  updateFloatingPosition(reference, container);
                }
              });
              updateFloatingPosition(reference, container);
            },

            onKeyDown(props) {
              return consumeSuggestionKeydown(
                props,
                renderer?.component.onKeyDown?.(props) ?? false,
              );
            },

            onUpdate(props) {
              if (!props.clientRect) {
                return;
              }

              syncItems(props.items);
              syncRange(props.range);
              suggestionState.setIsOpen(suggestionId, true);

              currentClientRect = props.clientRect;
              if (container) {
                container.style.display = "";
                updateFloatingPosition(reference, container);
              }
            },

            onExit() {
              cleanupAutoUpdate?.();
              renderer?.destroy();
              container?.remove();
              suggestionState.detachSuggestion(suggestionId);
            },
          };
        },
      }),
    ];
  },
});
