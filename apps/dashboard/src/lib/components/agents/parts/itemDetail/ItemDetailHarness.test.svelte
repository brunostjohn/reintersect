<script lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import { useItemDetail } from "./useItemDetail.svelte";
  import { useItemDetailPrefetch } from "./useItemDetailPrefetch.svelte";

  interface HarnessOptions {
    conversationId: string;
    itemId: string;
    enabled: boolean;
    active: boolean;
    livePart?: TranscriptPart;
  }

  interface Props {
    getOptions: () => HarnessOptions;
  }

  const { getOptions }: Props = $props();

  const detail = useItemDetail(() => getOptions());
  useItemDetailPrefetch(() => getOptions());

  export const part = () => detail.part;
  export const status = () => detail.status;
  export const stored = () => detail.stored;
</script>
