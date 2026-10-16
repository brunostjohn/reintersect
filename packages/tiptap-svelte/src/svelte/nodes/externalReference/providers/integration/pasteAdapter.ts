import type { IntegrationReferencePasteAdapter } from "./types";
import { setContext } from "svelte";

const INTEGRATION_REFERENCE_PASTE_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/integration-reference-paste-adapter",
);

export const setIntegrationReferencePasteAdapter = (adapter: IntegrationReferencePasteAdapter) =>
  setContext(INTEGRATION_REFERENCE_PASTE_ADAPTER_KEY, adapter);

export const getIntegrationReferencePasteAdapter = (contexts: ReadonlyMap<unknown, unknown>) =>
  contexts.get(INTEGRATION_REFERENCE_PASTE_ADAPTER_KEY) as
    | IntegrationReferencePasteAdapter
    | undefined;
