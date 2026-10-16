import type {
  IntegrationBlockDataAdapter,
  IntegrationBlockMode,
} from "#svelte/nodes/blockUi/context/index.ts";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import {
  IntegrationBlockStore,
  provideIntegrationBlock,
  setIntegrationBlockDataAdapter,
} from "#svelte/nodes/blockUi/context/index.ts";
import { provideAudienceSlots } from "#svelte/nodes/integrationBlock/audienceSlot/slots.ts";

const STANDALONE_SCOPE = "standalone";

const STATIC: IntegrationBlockMode = { kind: "static" };

const NO_BLOCK_DATA: IntegrationBlockDataAdapter = {
  viewer: undefined,
  useBlock: () => settledQuery(null),
  useViewerValues: () => settledQuery([]),
  useTallies: () => settledQuery([]),
};

export const provideStandaloneBlockUi = () => {
  setIntegrationBlockDataAdapter(NO_BLOCK_DATA);
  provideIntegrationBlock({
    blockId: () => STANDALONE_SCOPE,
    mode: () => STATIC,
    block: () => undefined,
    store: new IntegrationBlockStore(STANDALONE_SCOPE),
  });
  provideAudienceSlots(() => []);
};
