<script lang="ts">
  import Copy from "@lucide/svelte/icons/copy";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { resolve } from "$app/paths";

  interface Props {
    copiedFromId: string;
  }

  const { copiedFromId }: Props = $props();

  const source = useZeroQuery(() => queries.ai.conversation({ id: copiedFromId }));
  const reachable = $derived(source.complete && source.current !== undefined);

  const chipClass =
    "border-border/60 bg-background/60 text-muted-foreground inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-xs backdrop-blur";
</script>

{#snippet body()}
  <Copy class="size-3 shrink-0" />
  <span class="min-w-0 truncate">{m.agents_conversation_copied_from()}</span>
{/snippet}

{#if reachable}
  <a
    href={resolve(`/agents/${copiedFromId}`)}
    class="{chipClass} hover:text-foreground transition-colors"
  >
    {@render body()}
  </a>
{:else}
  <span class={chipClass}> {@render body()} </span>
{/if}
