import type { ReferenceDataAdapter } from "./types";
import { getContext, setContext } from "svelte";

const REFERENCE_DATA_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/reference-data-adapter",
);

export const setReferenceDataAdapter = (adapter: ReferenceDataAdapter) =>
  setContext(REFERENCE_DATA_ADAPTER_KEY, adapter);

export const useReferenceDataAdapter = () =>
  getContext<ReferenceDataAdapter | undefined>(REFERENCE_DATA_ADAPTER_KEY);

export const useReferenceImageUrls = () => useReferenceDataAdapter()?.imageUrls;
