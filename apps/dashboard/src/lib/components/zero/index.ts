import type ZeroVirtualizer from "$lib/components/zero/ZeroVirtualizer.svelte";

export {
  useZero as useZeroGeneric,
  useZeroMutation,
  useZeroQuery,
  Z,
  ZERO_CONTEXT_KEY,
  ZeroProvider,
} from "@reintersect/zero-svelte";
export * from "./useZero";
export { default as ZeroInit } from "./ZeroInit.svelte";
export { default as ZeroVirtualizer } from "./ZeroVirtualizer.svelte";
// biome-ignore lint/suspicious/noExplicitAny: we want to be able to use any type for the virtualizer
export type ZeroVirtualizerRef = ZeroVirtualizer<any, any>;
