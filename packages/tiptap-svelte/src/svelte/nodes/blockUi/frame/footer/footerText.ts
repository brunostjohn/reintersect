import { getContext, setContext } from "svelte";

const BLOCK_UI_FOOTER_TEXT_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/block-ui-footer-text",
);

export const provideFooterText = () => setContext(BLOCK_UI_FOOTER_TEXT_KEY, true);

export const useFooterText = () =>
  getContext<boolean | undefined>(BLOCK_UI_FOOTER_TEXT_KEY) === true;
