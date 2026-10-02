export type { ItemDetailPart, ItemDetailScope } from "./types";
export { default as ChainItemDetailSource } from "./ChainItemDetailSource.svelte";
export { useChainItemDetails } from "./chainItemDetails.svelte";
export {
  provideItemDetailScope,
  useChainItemDetail,
  useChainItemDetailPrefetch,
} from "./itemDetailScope.svelte";
export { retainedPart, retainPart } from "./retainedParts.svelte";
