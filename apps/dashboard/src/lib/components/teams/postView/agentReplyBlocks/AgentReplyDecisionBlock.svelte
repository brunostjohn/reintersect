<script lang="ts">
  import type { AgentBlockBodyProps } from "@reintersect/tiptap-svelte";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import AgentReplyDecisionBlockBody from "./AgentReplyDecisionBlockBody.svelte";

  const { id, live }: AgentBlockBodyProps = $props();

  const run = useZeroQuery(() => queries.decisions.runById({ runId: id }), { ttl: "1m" });
</script>

<div class="min-w-0">
  {#if run.current}
    <AgentReplyDecisionBlockBody run={run.current} {live} />
  {:else if run.error}
    <p
      class="flex min-w-0 items-center gap-1.5 px-4 py-3 text-[13px] leading-5 text-muted-foreground"
    >
      <CircleAlert class="size-3.5 shrink-0" aria-hidden="true" />
      <span class="min-w-0 truncate">{m.circles_agent_decision_block_error()}</span>
    </p>
  {:else if run.notFound}
    <p class="truncate px-4 py-3 text-[13px] leading-5 text-muted-foreground">
      {m.circles_agent_decision_block_unavailable()}
    </p>
  {:else}
    <div
      role="status"
      aria-label={m.circles_agent_decision_block_loading()}
      class="flex flex-col gap-0.5 px-4 py-3"
    >
      <div class="flex h-5 items-center gap-2">
        <Skeleton class="h-3 w-32" />
        <Skeleton class="h-3 w-24" />
      </div>
      <div class="flex h-5 items-center">
        <Skeleton class="h-2.5 w-20" />
      </div>
    </div>
  {/if}
</div>
