<script lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import type { QueryClient } from "@tanstack/svelte-query";
  import type { StoredItemOutputLoader } from "./types";
  import { untrack } from "svelte";
  import { provideStoredItemOutputs } from "./storedItemOutputs.svelte";
  import { useItemDetail } from "./useItemDetail.svelte";

  interface HarnessOptions {
    conversationId: string;
    itemId: string;
    enabled: boolean;
    livePart?: TranscriptPart;
  }

  interface Props {
    getOptions: () => HarnessOptions;
    load: StoredItemOutputLoader;
    queryClient: QueryClient;
  }

  const { getOptions, load, queryClient }: Props = $props();

  untrack(() => provideStoredItemOutputs({ load, queryClient }));

  const detail = useItemDetail(() => getOptions());

  export const part = () => detail.part;
  export const status = () => detail.status;
  export const stored = () => detail.stored;
  export const retry = () => detail.retry();
</script>
