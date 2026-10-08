import { Extension } from "@tiptap/core";
import { flushSync } from "svelte";
import { on } from "svelte/events";

const EDITOR_OVERLAY_SELECTOR =
  '[data-popover-content], [data-dropdown-menu-content], [role="dialog"], [role="menu"], [role="listbox"], [role="toolbar"]';

interface ExpandedReplyEscapeOptions {
  isExpanded: () => boolean;
  collapse: () => void;
}

export const expandedReplyEscape = ({ isExpanded, collapse }: ExpandedReplyEscapeOptions) =>
  Extension.create({
    name: "expandedReplyEscape",
    priority: 1,
    addKeyboardShortcuts: () => ({
      Escape: ({ editor }) => {
        if (!isExpanded()) return false;

        flushSync(collapse);
        editor.commands.scrollIntoView();
        return true;
      },
    }),
  });

interface ReplyComposerDismissOptions {
  element: HTMLElement;
  collapse: () => void;
  collapseAndFocus: () => void;
}

export const dismissExpandedReply = ({
  element,
  collapse,
  collapseAndFocus,
}: ReplyComposerDismissOptions) => {
  const composer = element.closest(".composer-box") ?? element;
  const outside = (event: Event) => {
    if (!(event.target instanceof Element)) return;
    if (composer.contains(event.target) || event.target.closest(EDITOR_OVERLAY_SELECTOR)) return;

    collapse();
  };
  const offPointer = on(document, "pointerdown", outside);
  const offFocus = on(document, "focusin", outside);
  const offEscape = on(document, "keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
    if (!(event.target instanceof Node && composer.contains(event.target))) return;

    event.preventDefault();
    collapseAndFocus();
  });

  return () => {
    offPointer();
    offFocus();
    offEscape();
  };
};
