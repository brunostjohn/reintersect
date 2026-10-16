import { getContext, setContext } from "svelte";

const BLOCK_UI_GLYPH_ONLY_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/block-ui-glyph-only",
);

export const provideGlyphOnly = () => setContext(BLOCK_UI_GLYPH_ONLY_KEY, true);

export const useGlyphOnly = () => getContext<boolean | undefined>(BLOCK_UI_GLYPH_ONLY_KEY) === true;
