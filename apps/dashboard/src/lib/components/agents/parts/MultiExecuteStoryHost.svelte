<script lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import type { StoredItemOutputLoader } from "./itemDetail";
  import type { PartByType } from "./types";
  import { projectItemPreview } from "@reintersect/database/agentTranscript";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import {
    provideConversationDisclosure,
    provideDisclosureScope,
  } from "$lib/components/agents/disclosure";
  import { disclosureStore } from "$lib/components/agents/disclosure/disclosureStore.svelte";
  import { toolMetaQueryKey } from "$lib/components/connections";
  import { provideStoryZero, STORY_COMPLETE, STORY_ERRORED } from "$lib/components/zero/storyZero";
  import { provideItemDetailScope, provideStoredItemOutputs } from "./itemDetail";
  import MultiExecutePart from "./MultiExecutePart.svelte";
  import { reducedDetailPart, STORED_TOOL_METAS } from "./storedOutputFixtures";

  type StoryDetail = "stored" | "inline" | "error";

  type ConnectorPart = PartByType<"tool-ExecuteConnectorTools">;

  interface Props {
    part: { readonly toolCallId: string };
    load: StoredItemOutputLoader;
    detail?: StoryDetail;
    opened?: ReadonlyArray<string>;
  }

  const { part, load, detail = "stored", opened = [] }: Props = $props();

  const PART_INDEX = 1;
  const MESSAGE_ID = "storedoutputmessage";
  const DISCLOSURE_SCOPE = "connector-calls";
  const PRELOADED = { cleanup: () => undefined, complete: Promise.resolve() };

  const conversationId = $props.id();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });

  const fullPart = $derived(part as unknown as TranscriptPart);
  const preview = $derived(
    projectItemPreview({
      partIndex: PART_INDEX,
      stepIndex: 0,
      segmentAnchor: 0,
      hidden: false,
      part: fullPart,
    }),
  );
  const shown = $derived((detail === "inline" ? fullPart : preview) as unknown as ConnectorPart);
  const reduced = $derived(reducedDetailPart(fullPart));

  for (const meta of STORED_TOOL_METAS) queryClient.setQueryData(toolMetaQueryKey(meta.slug), meta);

  setIsPhoneContext();
  provideStoryZero(
    () =>
      detail === "error"
        ? { current: undefined, details: STORY_ERRORED }
        : { current: { part: reduced }, details: STORY_COMPLETE },
    { current: { preload: () => PRELOADED } },
  );
  provideConversationDisclosure(() => conversationId);
  provideDisclosureScope(() => DISCLOSURE_SCOPE);
  provideItemDetailScope(() => ({
    conversationId,
    messageId: MESSAGE_ID,
    livePart: () => (detail === "inline" ? fullPart : undefined),
  }));

  untrack(() => {
    const intents = disclosureStore.conversation(conversationId);

    provideStoredItemOutputs({ load, queryClient });

    for (const row of opened) {
      intents.set(`${DISCLOSURE_SCOPE}/${part.toolCallId}/${row}`, {
        open: true,
        whileActive: false,
      });
    }
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <MultiExecutePart
      part={shown}
      partIndex={PART_INDEX}
      isLast
      shimmer={false}
      disclosureKey={part.toolCallId}
    />
  </Tooltip.Provider>
</QueryClientProvider>
