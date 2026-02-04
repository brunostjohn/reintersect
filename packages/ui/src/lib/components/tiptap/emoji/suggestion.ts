import type { EmojiItem } from "@tiptap/extension-emoji";
import type { SuggestionOptions } from "@tiptap/suggestion";
import index from "$lib/emojiIndex.json" with { type: "json" };
import Fuse, { type FuseIndex } from "fuse.js";
import { SvelteRenderer } from "../SvelteRenderer.svelte";
import { EmojiList } from ".";
import tippy, { type Instance } from "tippy.js";
import type { ComponentProps } from "svelte";
import Frecency from "@reintersect/frecency";
import { useSuggestionState } from "../suggestionState.svelte";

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
        });

        popup = tippy(document.body, {
          getReferenceClientRect: clientRect,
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

        if (!renderer || !popup) this?.onStart?.(props);

        renderer?.updateProps(props);

        popup?.setProps({
          getReferenceClientRect: props.clientRect,
        });
      },

      onKeyDown(props) {
        if (!renderer || !popup) return false;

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
