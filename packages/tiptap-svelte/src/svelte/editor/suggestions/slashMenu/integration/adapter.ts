import type {
  IntegrationCommandHost,
  IntegrationInsertTarget,
  IntegrationSlashAdapter,
} from "./types.ts";
import { getContext, setContext } from "svelte";

const INTEGRATION_SLASH_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/integration-slash-adapter",
);

const INTEGRATION_INSERT_TARGET_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/integration-insert-target",
);

const INTEGRATION_COMMAND_HOST_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/integration-command-host",
);

type ReadInsertTarget = () => IntegrationInsertTarget | undefined;

export const setIntegrationSlashAdapter = (adapter: IntegrationSlashAdapter) =>
  setContext(INTEGRATION_SLASH_ADAPTER_KEY, adapter);

export const getIntegrationSlashAdapter = (contexts: ReadonlyMap<unknown, unknown>) =>
  contexts.get(INTEGRATION_SLASH_ADAPTER_KEY) as IntegrationSlashAdapter | undefined;

export const useIntegrationSlashAdapter = () =>
  getContext<IntegrationSlashAdapter | undefined>(INTEGRATION_SLASH_ADAPTER_KEY);

export const setIntegrationInsertTarget = (read: ReadInsertTarget) =>
  setContext(INTEGRATION_INSERT_TARGET_KEY, read);

export const getIntegrationInsertTarget = (contexts: ReadonlyMap<unknown, unknown>) =>
  (contexts.get(INTEGRATION_INSERT_TARGET_KEY) as ReadInsertTarget | undefined)?.();

export const setIntegrationCommandHost = (host: IntegrationCommandHost) =>
  setContext(INTEGRATION_COMMAND_HOST_KEY, host);

export const getIntegrationCommandHost = (contexts: ReadonlyMap<unknown, unknown>) =>
  contexts.get(INTEGRATION_COMMAND_HOST_KEY) as IntegrationCommandHost | undefined;

export const useIntegrationCommandHost = () =>
  getContext<IntegrationCommandHost | undefined>(INTEGRATION_COMMAND_HOST_KEY);
