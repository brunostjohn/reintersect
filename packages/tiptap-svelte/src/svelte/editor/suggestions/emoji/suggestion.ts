import type { Editor } from "@tiptap/core";
import type { EmojiItem } from "@tiptap/extension-emoji";
import type { ComponentProps } from "svelte";
import { autoUpdate, type VirtualElement } from "@floating-ui/dom";
import Frecency from "@reintersect/frecency";
import { exitSuggestion, type SuggestionOptions } from "@tiptap/suggestion";
import { Array, Option } from "effect";
import Fuse from "fuse.js";
import { useSuggestionState } from "#svelte/editor/editorExtensions/suggestionState.svelte.ts";
import { SvelteRenderer } from "#svelte/SvelteRenderer.svelte.ts";
import {
  consumeSuggestionKeydown,
  fallbackClientRect,
  getSuggestionAppendTarget,
  updateFloatingPosition,
} from "../floatingPosition";
import EmojiList from "./EmojiList.svelte";
import {
  type CustomEmojiSuggestionItem,
  matchCustomEmoji,
  mergeSuggestionItems,
} from "./emojiSuggestionItems";

const EMOJI_SUGGESTION_POOL = 50;

export const emojiFrecency = new Frecency({
  key: "emoji-picker",
});

export const emojiSuggestion = {
  allowSpaces: false,
  shouldShow: ({ editor }) => editor.isFocused,
  items: ({ editor, query }) => {
    if (query.trim().length < 2) return [];

    const fuse = new Fuse<EmojiItem>(editor.storage.emoji.emojis, {
      keys: [
        { name: "shortcodes", weight: 1 },
        { name: "tags", weight: 0.3 },
      ],
      includeScore: true,
      threshold: 0.3,
      shouldSort: true,
      minMatchCharLength: 2,
    });

    const normalizedQuery = query.toLowerCase();
    const results = fuse.search(normalizedQuery);
    const custom = Option.match(Option.fromNullable(editor.storage.customEmoji?.adapter), {
      onNone: (): CustomEmojiSuggestionItem[] => [],
      onSome: (adapter) =>
        Array.filterMap(adapter.offered, (record) =>
          Option.map(
            matchCustomEmoji(record, normalizedQuery),
            ({ viaAlias }): CustomEmojiSuggestionItem => ({
              kind: "custom",
              record,
              sourceLabel: adapter.sourceOf(record).name,
              viaAlias: Option.getOrUndefined(viaAlias),
            }),
          ),
        ),
    });

    return mergeSuggestionItems({
      standard: results.map(({ item }) => item),
      custom,
      query,
      limit: EMOJI_SUGGESTION_POOL,
    });
  },
  render: () => {
    let renderer: SvelteRenderer<typeof EmojiList, ComponentProps<typeof EmojiList>> | null = null;
    let container: HTMLElement | null = null;
    let cleanupAutoUpdate: (() => void) | null = null;
    let currentClientRect: (() => DOMRect | null) | null = null;
    let currentEditor: Editor | null = null;
    let reference: VirtualElement | null = null;

    const suggestionState = useSuggestionState();

    return {
      onStart: ({ items, clientRect, command, query, editor, range }) => {
        if (query.trim().length < 2) return;

        currentEditor = editor;

        container = document.createElement("div");
        container.style.position = "fixed";
        container.style.width = "max-content";
        getSuggestionAppendTarget(editor).appendChild(container);

        renderer = new SvelteRenderer(EmojiList, {
          props: {
            items,
            command,
            query,
            editor,
            range,
          },
          element: container,
          context: new Map(),
        });

        currentClientRect = clientRect ?? null;
        reference = {
          contextElement: editor.view.dom,
          getBoundingClientRect: () => currentClientRect?.() ?? fallbackClientRect(),
        };
        const activeReference = reference;

        cleanupAutoUpdate = autoUpdate(activeReference, container, () => {
          if (container) {
            updateFloatingPosition(activeReference, container);
          }
        });
        updateFloatingPosition(activeReference, container);

        suggestionState.attachSuggestion(`${editor.commands.getEditorId()}-emojilist`, true);
      },

      onUpdate(props) {
        if (props.query.trim().length < 2) return;

        if (!(renderer && container)) this?.onStart?.(props);

        renderer?.updateProps(props);

        currentClientRect = props.clientRect ?? null;
        if (container) {
          container.style.display = "";
          if (reference) {
            updateFloatingPosition(reference, container);
          }
        }
      },

      onKeyDown(props) {
        if (!(renderer && container)) return false;

        if (props.event.key === "Escape") {
          container.style.display = "none";
          cleanupAutoUpdate?.();
          cleanupAutoUpdate = null;
          if (currentEditor) {
            exitSuggestion(currentEditor.view);
          }

          return consumeSuggestionKeydown(props, true);
        }

        return consumeSuggestionKeydown(props, renderer.component.onKeyDown(props));
      },

      onExit({ editor }) {
        cleanupAutoUpdate?.();
        cleanupAutoUpdate = null;
        if (renderer) {
          renderer.destroy();
          renderer = null;
        }
        container?.remove();
        container = null;
        currentEditor = null;
        reference = null;
        suggestionState.detachSuggestion(`${editor.commands.getEditorId()}-emojilist`);
      },
    };
  },
} satisfies Omit<SuggestionOptions, "editor">;
