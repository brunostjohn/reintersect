import type { IntegrationBlockActionsAdapter, IntegrationBlockDataAdapter } from "./types";
import { getContext, setContext } from "svelte";

const DATA_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/integration-block-data-adapter",
);

const ACTIONS_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/integration-block-actions-adapter",
);

export const setIntegrationBlockDataAdapter = (adapter: IntegrationBlockDataAdapter) =>
  setContext(DATA_ADAPTER_KEY, adapter);

export const useIntegrationBlockDataAdapter = () =>
  getContext<IntegrationBlockDataAdapter | undefined>(DATA_ADAPTER_KEY);

export const setIntegrationBlockActionsAdapter = (adapter: IntegrationBlockActionsAdapter) =>
  setContext(ACTIONS_ADAPTER_KEY, adapter);

export const useIntegrationBlockActionsAdapter = () =>
  getContext<IntegrationBlockActionsAdapter | undefined>(ACTIONS_ADAPTER_KEY);
