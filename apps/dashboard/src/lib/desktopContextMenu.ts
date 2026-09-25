import { m } from "@reintersect/copy/messages";
import { contextMenu } from "@todesktop/client-core";
import { on } from "svelte/events";
import { useIsDesktop } from "$lib/hooks/useIsDesktop.svelte";
import { getUrl } from "$lib/utils";

type ContextMenuItem = Extract<Parameters<typeof contextMenu.create>[0], unknown[]>[number];

const isEditable = (element: Element) => {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    return !(element.readOnly || element.disabled);
  }

  return element instanceof HTMLElement && element.isContentEditable;
};

const resolveLinkUrl = (anchor: Element | null) => {
  const href = anchor?.getAttribute("href");
  const url = getUrl(href, window.location.origin);
  return url?.protocol === "http:" || url?.protocol === "https:" ? url : null;
};

const handleContextMenu = (event: MouseEvent) => {
  // bits-ui context menus (posts, sidebar, etc.) preventDefault in their regions.
  if (event.defaultPrevented || !(event.target instanceof Element)) return;

  const { target } = event;
  const hasSelection = !!window.getSelection()?.toString();
  const linkUrl = resolveLinkUrl(target.closest("a[href]") ?? null);

  const items: ContextMenuItem[] = [];
  // The ContextMenuItem type requires a label or role on every item,
  // separators included; the label is never rendered.
  const separator: ContextMenuItem = { type: "separator", label: "" };

  if (isEditable(target)) {
    items.push(
      { role: "undo" },
      { role: "redo" },
      separator,
      { role: "cut" },
      { role: "copy" },
      { role: "paste" },
      { role: "pasteAndMatchStyle" },
      separator,
      { role: "selectAll" },
    );
  } else if (hasSelection) {
    items.push({ role: "copy" });
  }

  if (linkUrl) {
    if (items.length > 0) items.push(separator);
    items.push({
      label: m.notifications_desktop_context_copy_link(),
      onClick: () => {
        void navigator.clipboard.writeText(linkUrl.toString());
      },
    });
  }

  if (items.length === 0) return;

  event.preventDefault();
  void contextMenu.create(items);
};

/**
 * Electron shows no context menu at all by default, so right-click in the
 * desktop app is dead air — no copy/paste in editors, nothing on selections.
 * This installs a native menu built from the DOM context under the cursor.
 *
 * Note: spelling suggestions aren't included because ToDesktop's RPC bridge
 * doesn't forward Electron's context-menu params (which carry them) to the
 * renderer.
 */
export const initDesktopContextMenu = () => {
  if (!useIsDesktop().current) return;

  const off = on(window, "contextmenu", handleContextMenu);

  return () => {
    off();
  };
};
