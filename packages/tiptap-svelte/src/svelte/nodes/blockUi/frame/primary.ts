import type { PrimaryZone } from "@reintersect/tiptap/isomorphic/blockUiView";
import { getContext, setContext } from "svelte";

export type ActionScope = "root" | "form";

const BLOCK_UI_PRIMARY_KEY: unique symbol = Symbol.for("@reintersect/tiptap/block-ui-primary");

const BLOCK_UI_ACTION_SCOPE_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/block-ui-action-scope",
);

const NO_PRIMARY: PrimaryZone = "none";

export const provideBlockUiPrimary = (read: () => PrimaryZone) =>
  setContext(BLOCK_UI_PRIMARY_KEY, read);

export const useBlockUiPrimary = () => {
  const read = getContext<(() => PrimaryZone) | undefined>(BLOCK_UI_PRIMARY_KEY);

  return {
    get current() {
      return read?.() ?? NO_PRIMARY;
    },
  };
};

export const provideActionScope = (scope: ActionScope) =>
  setContext(BLOCK_UI_ACTION_SCOPE_KEY, scope);

export const useActionScope = () => getContext<ActionScope | undefined>(BLOCK_UI_ACTION_SCOPE_KEY);
