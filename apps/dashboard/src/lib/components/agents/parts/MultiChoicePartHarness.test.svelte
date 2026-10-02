<script lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import type { PartByType } from "./types";
  import ChainItemDetailPlayground from "./ChainItemDetailPlayground.svelte";
  import MultiChoicePart from "./MultiChoicePart.svelte";

  interface Props {
    part: PartByType<"tool-multiChoice">;
    detail?: "loading" | "error" | TranscriptPart;
    scoped?: boolean;
  }

  const { part, detail, scoped = true }: Props = $props();
</script>

{#if scoped}
  <ChainItemDetailPlayground {detail}>
    <MultiChoicePart {part} partIndex={4} isLast shimmer={false} disclosureKey={part.toolCallId} />
  </ChainItemDetailPlayground>
{:else}
  <MultiChoicePart {part} partIndex={4} isLast shimmer={false} />
{/if}
