import type { TiptapController } from "@reintersect/tiptap-svelte";

export interface StoryEditorSlot {
  readonly onready: (controller: TiptapController | null) => void;
}

export interface StoryDocumentChromeSlot {
  readonly controller: TiptapController | null;
  readonly live: boolean;
  readonly staticLayer: HTMLElement | null;
}
