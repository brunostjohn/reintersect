<script lang="ts">
  import type { AppBuilderToolPart } from "./types";
  import AppTryApproval from "./AppTryApproval.svelte";
  import { useTryApproval } from "./tryApproval.svelte";

  interface Props {
    part: AppBuilderToolPart;
    conversationId: string;
  }

  const { part, conversationId }: Props = $props();

  const approval = useTryApproval({ conversationId: () => conversationId, part: () => part });

  const waiting = $derived(approval.pending?.status === "pending" ? approval.pending : undefined);
</script>

{#if waiting}
  <div class="animate-chain-step-reveal motion-reduce:animate-none">
    <AppTryApproval pending={waiting} row={approval.row} nowMs={approval.nowMs} />
  </div>
{/if}
