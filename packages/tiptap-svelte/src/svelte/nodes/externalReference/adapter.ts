import type { ExternalReferenceAdapter } from "./types";
import { getContext, setContext } from "svelte";

const EXTERNAL_REFERENCE_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/external-reference-adapter",
);

export const setExternalReferenceAdapter = (adapter: ExternalReferenceAdapter) =>
  setContext(EXTERNAL_REFERENCE_ADAPTER_KEY, adapter);

export const getExternalReferenceAdapter = (contexts: ReadonlyMap<unknown, unknown>) =>
  contexts.get(EXTERNAL_REFERENCE_ADAPTER_KEY) as ExternalReferenceAdapter | undefined;

export const useExternalReferenceAdapter = () =>
  getContext<ExternalReferenceAdapter | undefined>(EXTERNAL_REFERENCE_ADAPTER_KEY);
