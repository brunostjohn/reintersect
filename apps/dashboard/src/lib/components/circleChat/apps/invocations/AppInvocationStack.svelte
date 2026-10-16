<script lang="ts">
  import type { AppInvocationRow } from "./types";
  import { cn } from "@reintersect/ui";
  import AppInvocationItem from "./AppInvocationItem.svelte";
  import { useAppInvocationActions } from "./appInvocationActions.svelte";
  import { canRerun } from "./commandRerun";

  interface Props {
    invocations: ReadonlyArray<AppInvocationRow>;
    class?: string;
  }

  const { invocations, class: className }: Props = $props();

  const actions = useAppInvocationActions();
</script>

{#if invocations.length > 0}
  <div class={cn("flex min-w-0 flex-col gap-2", className)} data-app-invocations="">
    {#each invocations as invocation (invocation.id)}
      <AppInvocationItem
        {invocation}
        {actions}
        onRunAgain={canRerun(invocation) ? () => actions.runAgain(invocation) : undefined}
      />
    {/each}
  </div>
{/if}
