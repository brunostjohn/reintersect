import type { Editor } from "@tiptap/core";
import type { TiptapConfig } from "./types";
import { watch } from "runed";

export const DEFAULT_SCROLL_MARGIN = 80;
export const DEFAULT_SCROLL_THRESHOLD = 80;

interface BindReactiveEditorOptions {
  editor: Editor;
  saveKey: TiptapConfig["saveKey"];
  scrollMargin: TiptapConfig["scrollMargin"];
  scrollThreshold: TiptapConfig["scrollThreshold"];
  onSaveKeyChange: (saveKey: string | undefined) => void;
}

/** Binds each live controller option to only the Svelte state read by its own getter. */
export const bindReactiveEditorOptions = (options: BindReactiveEditorOptions): void => {
  if (options.saveKey) {
    watch(
      options.saveKey,
      (saveKey, previousSaveKey) => {
        if (saveKey !== previousSaveKey) options.onSaveKeyChange(saveKey);
      },
      { lazy: true },
    );
  }

  if (!(options.scrollMargin || options.scrollThreshold)) return;

  const readScrollMargin = options.scrollMargin ?? (() => undefined);
  const readScrollThreshold = options.scrollThreshold ?? (() => undefined);

  watch(
    [readScrollMargin, readScrollThreshold],
    ([scrollMargin, scrollThreshold], previous) => {
      if (scrollMargin === previous[0] && scrollThreshold === previous[1]) return;

      options.editor.setOptions({
        editorProps: {
          ...options.editor.options.editorProps,
          scrollMargin: scrollMargin ?? DEFAULT_SCROLL_MARGIN,
          scrollThreshold: scrollThreshold ?? DEFAULT_SCROLL_THRESHOLD,
        },
      });
    },
    { lazy: true },
  );
};
