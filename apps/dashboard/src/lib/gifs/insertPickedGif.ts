import type { Editor } from "@tiptap/core";
import type { KlipyGif } from "./types";
import { analytics } from "$lib/analytics";

export const insertPickedGif = (editor: Editor, gif: KlipyGif) => {
  if (editor.isDestroyed || !editor.isEditable) return false;

  const inserted = editor
    .chain()
    .focus()
    .setImages([{ src: gif.file.hd.gif.url, alt: gif.title }])
    .run();
  if (inserted) analytics.capture("gif_inserted", { provider: "klipy" });

  return inserted;
};
