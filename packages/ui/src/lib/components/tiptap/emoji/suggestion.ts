import type { EmojiItem } from "@tiptap/extension-emoji";
import type { SuggestionOptions } from "@tiptap/suggestion";
import type { ComponentProps } from "svelte";
import Frecency from "@reintersect/frecency";
import Fuse, { type FuseIndex } from "fuse.js";
import tippy, { type Instance } from "tippy.js";
import { EmojiList } from "$lib/components/tiptap/emoji";
import { SvelteRenderer } from "$lib/components/tiptap/SvelteRenderer.svelte";
import { useSuggestionState } from "$lib/components/tiptap/suggestionState.svelte";
import index from "$lib/emojiIndex.json" with { type: "json" };

export const emojiFrecency = new Frecency({
  key: "emoji-picker",
});

const emojiIndexMemo = { current: null } as { current: FuseIndex<EmojiItem> | null };

const getEmojiIndex = () => {
  if (emojiIndexMemo.current) return emojiIndexMemo.current;
  const emojiIndex = Fuse.parseIndex(index as any);
  emojiIndexMemo.current = emojiIndex;
  return emojiIndex;
};

export const emojiSuggestion = {
  allowSpaces: false,
  items: ({ editor, query }) => {
    if (query.trim().length < 2) return [];

    const fuse = new Fuse<EmojiItem>(
      editor.storage.emoji.emojis,
      {
        keys: [
          { name: "shortcodes", weight: 1 },
          { name: "tags", weight: 0.3 },
        ],
        includeScore: true,
        threshold: 0.3,
        shouldSort: true,
        minMatchCharLength: 2,
      },
      getEmojiIndex(),
    );

    const results = fuse.search(query.toLowerCase());

    return results.map(({ item }) => item);
  },
  render: () => {
    let renderer: SvelteRenderer<typeof EmojiList, ComponentProps<typeof EmojiList>> | null = null;
    let popup: Instance | null = null;

    const suggestionState = useSuggestionState();

    return {
      onStart: ({ items, clientRect, command, query, editor }) => {
        if (query.trim().length < 2) return;

        renderer = new SvelteRenderer(EmojiList, {
          props: {
            items,
            command,
            query,
          },
          element: document.body,
          context: new Map(),
        });

        popup = tippy(document.body, {
          getReferenceClientRect: () =>
            clientRect?.() ?? {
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
          content: renderer.dom,
          showOnCreate: true,
          interactive: true,
          trigger: "manual",
          placement: "bottom-start",
        });

        suggestionState.attachSuggestion(`${editor.commands.getEditorId()}-emojilist`, true);
      },

      onUpdate(props) {
        if (props.query.trim().length < 2) return;

        if (!(renderer && popup)) this?.onStart?.(props);

        renderer?.updateProps(props);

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

      onKeyDown(props) {
        if (!(renderer && popup)) return false;

        if (props.event.key === "Escape") {
          popup.hide();
          renderer.destroy();

          return true;
        }

        return renderer.component.onKeyDown(props);
      },

      onExit({ editor }) {
        if (popup) {
          popup.destroy();
          popup = null;
        }
        if (renderer) {
          renderer.destroy();
          renderer = null;
        }
        suggestionState.detachSuggestion(`${editor.commands.getEditorId()}-emojilist`);
      },
    };
  },
} satisfies Omit<SuggestionOptions, "editor">;
