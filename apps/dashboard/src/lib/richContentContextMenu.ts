interface ContextMenuTarget {
  pointerType?: string;
  target: EventTarget | null;
}

interface MessageContextMenuTarget extends ContextMenuTarget {
  currentTarget: EventTarget | null;
}

interface RichContentActionResolver {
  resolve: (target: Element, boundary: HTMLElement) => readonly unknown[];
}

interface MessageContextMenuOptions {
  hasEntityActions: boolean;
  richContentActions: RichContentActionResolver | undefined;
}

/** Keep native touch/pen selection and image menus instead of competing with browser behavior. */
export const shouldOpenRichContentContextMenu = ({ pointerType, target }: ContextMenuTarget) =>
  pointerType !== "touch" &&
  pointerType !== "pen" &&
  !(target instanceof Element && target.closest("img"));

/** Avoid replacing the native menu when a DM has no message-level or target-level actions. */
export const shouldOpenMessageContextMenu = (
  event: MessageContextMenuTarget,
  { hasEntityActions, richContentActions }: MessageContextMenuOptions,
) => {
  if (!shouldOpenRichContentContextMenu(event)) return false;
  if (hasEntityActions) return true;

  const { currentTarget, target } = event;
  if (!(currentTarget instanceof HTMLElement && target instanceof Element)) return false;

  const link = target.closest("a[href]");
  if (link && currentTarget.contains(link)) return true;

  return Boolean(richContentActions?.resolve(target, currentTarget).length);
};
