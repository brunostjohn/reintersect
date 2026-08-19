<script lang="ts">
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import InteractiveMention from "./InteractiveMention.svelte";
  import StaticMention from "./StaticMention.svelte";

  interface Props {
    id: string | null;
    text?: string | null;
    itemType?: string | null;
    emoji?: string | null;
    contextLabel?: string | null;
    class?: string;
  }

  const props: Props = $props();

  const interactive = useRichContentInteractive();
</script>

{#if interactive.current}
  <InteractiveMention {...props} />
{:else}
  <StaticMention {...props} />
{/if}
