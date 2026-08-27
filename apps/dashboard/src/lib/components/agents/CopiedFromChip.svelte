<script lang="ts">
  import Copy from "@lucide/svelte/icons/copy";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { resolve } from "$app/paths";

  interface Props {
    copiedFromId: string;
  }

  const { copiedFromId }: Props = $props();

  const source = useZeroQuery(() => queries.ai.conversation({ id: copiedFromId }));

  const chipClass =
    "border-border/60 bg-background/60 text-muted-foreground inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs backdrop-blur";
</script>

{#if source.current}
  <a
    href={resolve(`/agents/${copiedFromId}`)}
    class="{chipClass} hover:text-foreground transition-colors"
  >
    <Copy class="size-3" />
    Copied from a shared conversation
  </a>
{:else}
  <span class={chipClass}>
    <Copy class="size-3" />
    Copied from a shared conversation
  </span>
{/if}
