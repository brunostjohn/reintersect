import type { BlockUiAssetAdapter } from "./types.ts";
import { getContext, setContext } from "svelte";

const BLOCK_UI_ASSET_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/block-ui-asset-adapter",
);

export const setBlockUiAssetAdapter = (adapter: BlockUiAssetAdapter) =>
  setContext(BLOCK_UI_ASSET_ADAPTER_KEY, adapter);

export const useBlockUiAssetAdapter = () =>
  getContext<BlockUiAssetAdapter | undefined>(BLOCK_UI_ASSET_ADAPTER_KEY);
