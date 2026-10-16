import type { IntegrationAppAdapter } from "./types";
import { getContext, setContext } from "svelte";

const INTEGRATION_APP_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/integration-app-adapter",
);

export const setIntegrationAppAdapter = (adapter: IntegrationAppAdapter) =>
  setContext(INTEGRATION_APP_ADAPTER_KEY, adapter);

export const useIntegrationAppAdapter = () =>
  getContext<IntegrationAppAdapter | undefined>(INTEGRATION_APP_ADAPTER_KEY);

export const useIntegrationApp = (appId: () => string | undefined) => {
  const query = useIntegrationAppAdapter()?.useApp(() => {
    const id = appId();

    return id === undefined ? undefined : { appId: id };
  });

  return {
    get current() {
      return query?.current;
    },
  };
};
