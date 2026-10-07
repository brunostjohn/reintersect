<script lang="ts">
  import type { StoredItemOutputLoader } from "$lib/components/agents/parts/itemDetail";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import {
    provideConversationDisclosure,
    provideDisclosureScope,
  } from "$lib/components/agents/disclosure";
  import { disclosureStore } from "$lib/components/agents/disclosure/disclosureStore.svelte";
  import {
    provideItemDetailScope,
    provideStoredItemOutputs,
  } from "$lib/components/agents/parts/itemDetail";
  import {
    reducedDetailPart,
    STORED_TOOL_METAS,
  } from "$lib/components/agents/parts/storedOutputFixtures";
  import ChainSegmentItems from "$lib/components/agents/rows/ChainSegmentItems.svelte";
  import { toolMetaQueryKey } from "$lib/components/connections";
  import { provideStoryZero, STORY_COMPLETE } from "$lib/components/zero/storyZero";
  import { harnessTurnItems } from "./harnessCoverageFixtures";
  import { projectHarnessDetail } from "./harnessItems";

  interface Props {
    part: { readonly toolCallId: string };
    load: StoredItemOutputLoader;
    queryClient?: QueryClient;
    opened?: boolean;
  }

  const { part, load, queryClient = new QueryClient(), opened = false }: Props = $props();

  const MESSAGE_ID = "storedoutputmessage";
  const DISCLOSURE_SCOPE = "stored-output";
  const HARNESS = { live: false };
  const NOW_MS = Date.now();
  const PRELOADED = { cleanup: () => undefined, complete: Promise.resolve() };

  const conversationId = $props.id();

  const turn = $derived(harnessTurnItems([part]));
  const reduced = $derived(reducedDetailPart(part));

  setIsPhoneContext();
  provideStoryZero(() => ({ current: { part: reduced }, details: STORY_COMPLETE }), {
    current: { preload: () => PRELOADED },
  });
  provideConversationDisclosure(() => conversationId);
  provideDisclosureScope(() => DISCLOSURE_SCOPE);
  provideItemDetailScope(() => ({
    conversationId,
    messageId: MESSAGE_ID,
    livePart: () => undefined,
    project: projectHarnessDetail(HARNESS),
  }));

  untrack(() => {
    for (const meta of STORED_TOOL_METAS) {
      queryClient.setQueryData(toolMetaQueryKey(meta.slug), meta);
    }

    provideStoredItemOutputs({ load, queryClient });

    if (opened) {
      disclosureStore
        .conversation(conversationId)
        .set(`${DISCLOSURE_SCOPE}/${part.toolCallId}`, { open: true, whileActive: false });
    }
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <ChainSegmentItems
      items={turn.items}
      chainActive={false}
      open
      nowMs={NOW_MS}
      {conversationId}
      harness={HARNESS}
    />
  </Tooltip.Provider>
</QueryClientProvider>
