import { Array } from "effect";
import { flushSync } from "svelte";

const MENU_BUTTON = 'button[aria-haspopup="menu"]';

const ENABLED_CHECKBOX = '[role="checkbox"]:not(:disabled)';

const SUGGESTION_ACCEPT = "[data-suggestion-accept]";

const SUGGESTED_FILTER = '[data-filter="suggested"]';

export const ROW_FOCUS_TARGETS = [MENU_BUTTON, ENABLED_CHECKBOX];

export const REVIEW_FOCUS_TARGETS = [SUGGESTION_ACCEPT, MENU_BUTTON, SUGGESTED_FILTER];

export const ACCEPT_ALL_FOCUS_TARGETS = [SUGGESTED_FILTER];

const takesFocus = (node: HTMLElement) => {
  node.focus();

  return node.ownerDocument.activeElement === node;
};

export const focusFirst = (within: Element, targets: readonly string[]) =>
  Array.some(targets, (selector) =>
    Array.some(Array.fromIterable(within.querySelectorAll<HTMLElement>(selector)), takesFocus),
  );

export interface SettleFocusOptions {
  readonly within: Element | null | undefined;
  readonly targets: readonly string[];
  readonly change: () => void;
}

export const settleFocus = ({ within, targets, change }: SettleFocusOptions) => {
  flushSync(change);
  if (within?.isConnected) focusFirst(within, targets);
};
