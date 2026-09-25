<script lang="ts">
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import InteractiveCustomEmoji from "./InteractiveCustomEmoji.svelte";
  import StaticCustomEmoji from "./StaticCustomEmoji.svelte";

  interface Props {
    id: string | null;
    name: string | null;
    class?: string;
  }

  const props: Props = $props();

  const interactive = useRichContentInteractive();
</script>

{#if interactive.current}
  <InteractiveCustomEmoji {...props} />
{:else}
  <StaticCustomEmoji {...props} />
{/if}
