import { type Editor, Extension, type Range } from "@tiptap/core";
import Suggestion, { type SuggestionKeyDownProps } from "@tiptap/suggestion";
import Fuse from "fuse.js";
import { type Component, mount, unmount } from "svelte";
import { writable } from "svelte/store";
import tippy, { type Instance } from "tippy.js";
import { blocks } from "./blocks";
import SlashMenu from "./SlashMenu.svelte";

interface SlashMenuHandle {
  onKeyDown: (props: SuggestionKeyDownProps) => boolean;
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
        render: () => {
          let component: SlashMenuHandle | null = null;
          let container: HTMLElement | null = null;
          let popup: Instance | null = null;
          const itemsStore = writable<
            {
              title: string;
              description: string;
              icon: Component;
              command: (props: { editor: Editor; range: Range }) => void;
            }[]
          >([]);
          const rangeStore = writable<Range>({ from: 0, to: 0 });
          const queryStore = writable<string>("");

          return {
            onStart: (props) => {
              container = document.createElement("div");

              component = mount(SlashMenu, {
                target: container,
                props: {
                  editor: this.editor,
                  items: itemsStore,
                  range: rangeStore,
                  query: queryStore,
                },
              }) as SlashMenuHandle;

              itemsStore.set(props.items);
              rangeStore.set(props.range);
              queryStore.set(props.query);
              if (!props.clientRect) {
                return;
              }

              popup = tippy(document.body, {
                getReferenceClientRect: () =>
                  props.clientRect?.() ?? {
                    right: 0,
                    bottom: 0,
                    left: 0,
                    top: 0,
                    width: 0,
                    height: 0,
                    x: 0,
                    y: 0,
                    toJSON: () => ({
                      right: 0,
                      bottom: 0,
                      left: 0,
                      top: 0,
                      width: 0,
                      height: 0,
                      x: 0,
                      y: 0,
                    }),
                  },
                appendTo: () => document.body,
                content: container,
                showOnCreate: true,
                interactive: true,
                trigger: "manual",
                placement: "bottom-start",
              });
            },

            onKeyDown(props) {
              if (props.event.key === "Escape") {
                popup?.hide();

                return true;
              }

              return component?.onKeyDown?.(props) ?? false;
            },

            onUpdate(props) {
              if (!props.clientRect) {
                return;
              }

              itemsStore.set(props.items);
              rangeStore.set(props.range);
              queryStore.set(props.query);

              popup?.setProps({
                getReferenceClientRect: () =>
                  props.clientRect?.() ?? {
                    right: 0,
                    bottom: 0,
                    left: 0,
                    top: 0,
                    width: 0,
                    height: 0,
                    x: 0,
                    y: 0,
                    toJSON: () => ({
                      right: 0,
                      bottom: 0,
                      left: 0,
                      top: 0,
                      width: 0,
                      height: 0,
                      x: 0,
                      y: 0,
                    }),
                  },
              });
            },

            onExit() {
              popup?.destroy();
              if (component) {
                unmount(component);
              }
              container?.remove();
            },
          };
        },
      }),
    ];
  },
});
