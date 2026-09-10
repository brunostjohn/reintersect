import type { Attachment } from "svelte/attachments";

export const createTiptapScrollTarget =
  (editorId: string): Attachment<HTMLElement> =>
  (element) => {
    element.dataset.tiptapScrollTarget = editorId;

    return () => {
      if (element.dataset.tiptapScrollTarget === editorId) {
        delete element.dataset.tiptapScrollTarget;
      }
    };
  };
