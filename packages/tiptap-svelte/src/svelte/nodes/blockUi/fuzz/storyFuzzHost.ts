import type { FuzzedBlock } from "@reintersect/tiptap/isomorphic/blockUi/fixtures";
import type { IntegrationBlockRow } from "#svelte/nodes/blockUi/context/index.ts";
import { fuzzImageUrl } from "@reintersect/tiptap/isomorphic/blockUi/fixtures";
import { Array, Option } from "effect";
import { provideContentMutations } from "#svelte/adapters/contentMutations.ts";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import {
  setIntegrationBlockActionsAdapter,
  setIntegrationBlockDataAdapter,
} from "#svelte/nodes/blockUi/context/index.ts";
import { setBlockUiAssetAdapter } from "#svelte/nodes/blockUi/data/assets.ts";
import { StoryBlockBackend } from "#svelte/nodes/blockUi/interactive/stories/storyBackend.svelte.ts";
import { setIntegrationAppAdapter } from "#svelte/nodes/externalReference/providers/integration/appAdapter.ts";

export interface FuzzHostOptions {
  readonly block: FuzzedBlock;
  readonly blockId: string;
}

export const provideFuzzIntegrationHost = ({ block, blockId }: FuzzHostOptions) => {
  const backend = new StoryBlockBackend({
    viewerValues: block.viewerValues,
    tallies: block.tallies,
    talliesLoading: false,
    dispatch: "notice",
    search: "results",
    fieldErrors: {},
  });
  const row: IntegrationBlockRow = {
    id: blockId,
    revision: 1,
    final: false,
    tree: block.document,
    summary: block.document.attrs.summary,
    reopenable: false,
    canReopen: false,
    audienceSlots: Array.filterMap(block.slots, ({ slot, tree, visible }) =>
      visible ? Option.some({ slot, tree }) : Option.none(),
    ),
    staleAfter: null,
  };

  provideContentMutations(() => true);
  setBlockUiAssetAdapter({ imageUrl: fuzzImageUrl });
  setIntegrationAppAdapter({ useApp: () => settledQuery(block.attribution) });
  setIntegrationBlockDataAdapter({ ...backend.data, useBlock: () => settledQuery(row) });
  setIntegrationBlockActionsAdapter({ ...backend.actions, reopen: () => undefined });
};
