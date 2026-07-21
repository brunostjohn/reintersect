import { getContext } from "svelte";
import { contextMenuInvocationContextKey } from "./contextKeys";

export interface ContextMenuSelectionSnapshot {
  readonly ranges: readonly Range[];
  readonly text: string;
}

export interface ContextMenuInvocation {
  readonly target: Element;
  readonly trigger: HTMLElement;
  readonly selection: ContextMenuSelectionSnapshot | null;
}

export interface ContextMenuInvocationContext {
  readonly current: ContextMenuInvocation | null;
}

export interface ContextMenuInvocationState extends ContextMenuInvocationContext {
  clear: () => void;
  setCurrent: (invocation: ContextMenuInvocation | null) => void;
}

const isNodeWithin = (boundary: HTMLElement, node: Node) =>
  boundary === node || boundary.contains(node);

const isRangeWithin = (boundary: HTMLElement, range: Range) =>
  isNodeWithin(boundary, range.startContainer) && isNodeWithin(boundary, range.endContainer);

const rangeIntersectsTarget = (range: Range, target: Element) => {
  try {
    return range.intersectsNode(target);
  } catch {
    return false;
  }
};

const pointIsWithinRect = (clientX: number, clientY: number, rect: DOMRect) =>
  clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;

const invocationIntersectsSelection = (
  ranges: Range[],
  target: Element,
  clientX: number,
  clientY: number,
) => {
  const hasPointerCoordinates = clientX !== 0 || clientY !== 0;

  if (!hasPointerCoordinates) {
    return ranges.some((range) => rangeIntersectsTarget(range, target));
  }

  let hasClientRect = false;

  for (const range of ranges) {
    if (typeof range.getClientRects !== "function") {
      continue;
    }

    for (const rect of Array.from(range.getClientRects())) {
      hasClientRect = true;

      if (pointIsWithinRect(clientX, clientY, rect)) {
        return true;
      }
    }
  }

  if (hasClientRect) {
    return false;
  }

  return ranges.some((range) => rangeIntersectsTarget(range, target));
};

const createSelectionSnapshot = (
  trigger: HTMLElement,
  target: Element,
  clientX: number,
  clientY: number,
): ContextMenuSelectionSnapshot | null => {
  const selection = trigger.ownerDocument.getSelection();

  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null;
  }

  const ranges: Range[] = [];

  for (let index = 0; index < selection.rangeCount; index += 1) {
    const range = selection.getRangeAt(index);

    if (range.collapsed) {
      continue;
    }

    if (!isRangeWithin(trigger, range)) {
      return null;
    }

    ranges.push(range);
  }

  const text = selection.toString();

  if (
    ranges.length === 0 ||
    text.length === 0 ||
    !invocationIntersectsSelection(ranges, target, clientX, clientY)
  ) {
    return null;
  }

  return { ranges: ranges.map((range) => range.cloneRange()), text };
};

const resolveTarget = (event: MouseEvent, trigger: HTMLElement) => {
  if (event.target instanceof Element) {
    return event.target;
  }

  if (event.target instanceof Node && event.target.parentElement) {
    return event.target.parentElement;
  }

  return trigger;
};

export const createContextMenuInvocation = (event: MouseEvent): ContextMenuInvocation | null => {
  if (!(event.currentTarget instanceof HTMLElement)) {
    return null;
  }

  const trigger = event.currentTarget;
  const target = resolveTarget(event, trigger);

  return {
    target,
    trigger,
    selection: createSelectionSnapshot(trigger, target, event.clientX, event.clientY),
  };
};

export const getContextMenuInvocationState = () => {
  const context = getContext<ContextMenuInvocationState | undefined>(
    contextMenuInvocationContextKey,
  );

  if (!context) {
    throw new Error(
      "useContextMenuInvocation must be called inside a DropdownContextMenu.Root or DropdownContextMenu.ContextRoot descendant.",
    );
  }

  return context;
};

export const useContextMenuInvocation = (): ContextMenuInvocationContext =>
  getContextMenuInvocationState();
