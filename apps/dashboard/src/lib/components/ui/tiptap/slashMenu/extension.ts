import { Editor, Extension, type Range } from "@tiptap/core";
import Suggestion, { type SuggestionKeyDownProps } from "@tiptap/suggestion";
import tippy, { type Instance } from "tippy.js";
import { mount, unmount, type Component } from "svelte";
import Fuse from "fuse.js";
import { writable } from "svelte/store";
import SlashMenu from "./SlashMenu.svelte";
import { blocks } from "./blocks";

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
          // eslint-disable-next-line @typescript-eslint/no-empty-object-type
          let component: { onKeyDown: (props: SuggestionKeyDownProps) => boolean } | null = null;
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
              });

              itemsStore.set(props.items);
              rangeStore.set(props.range);
              queryStore.set(props.query);
              if (!props.clientRect) {
                return;
              }

              popup = tippy(document.body, {
                getReferenceClientRect: props.clientRect,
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
                getReferenceClientRect: props.clientRect,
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
