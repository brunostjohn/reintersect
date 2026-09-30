import type { ReferenceDisplay } from "@reintersect/tiptap/isomorphic";
import type { Component } from "svelte";
import LayoutPanelTop from "@lucide/svelte/icons/layout-panel-top";
import Link from "@lucide/svelte/icons/link";
import Tag from "@lucide/svelte/icons/tag";
import { m } from "@reintersect/copy/messages";

export type ReferencePasteChooseMethod = "keyboard" | "pointer";

export type ReferencePasteDismissMethod = "escape" | "outside";

export interface ReferencePasteItem {
  display: ReferenceDisplay;
  label: string;
  description: string;
  icon: Component;
}

export interface ReferencePasteKeyDownProps {
  event: KeyboardEvent;
}

export const REFERENCE_PASTE_ITEMS: ReadonlyArray<ReferencePasteItem> = [
  {
    display: "link",
    label: m.editor_references_paste_as_link(),
    description: m.editor_references_paste_as_link_description(),
    icon: Link,
  },
  {
    display: "chip",
    label: m.editor_references_paste_as_chip(),
    description: m.editor_references_paste_as_chip_description(),
    icon: Tag,
  },
  {
    display: "block",
    label: m.editor_references_paste_as_block(),
    description: m.editor_references_paste_as_block_description(),
    icon: LayoutPanelTop,
  },
];

export const REFERENCE_PASTE_DEFAULT_INDEX = 1;

export const referencePasteIndexOf = (display: ReferenceDisplay) => {
  const index = REFERENCE_PASTE_ITEMS.findIndex((item) => item.display === display);

  return index < 0 ? REFERENCE_PASTE_DEFAULT_INDEX : index;
};
