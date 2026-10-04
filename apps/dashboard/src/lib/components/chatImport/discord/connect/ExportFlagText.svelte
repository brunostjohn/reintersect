<script lang="ts">
  import { DISCORD_EXPORT_PROSE_FLAGS } from "./discordExportCommand";

  interface Props {
    text: string;
  }

  const { text }: Props = $props();

  const segments = $derived(text.split(DISCORD_EXPORT_PROSE_FLAGS));
</script>

{#each segments as segment, index (index)}
  {#if index % 2 === 1}
    <code class="whitespace-nowrap rounded bg-muted px-1 py-px font-mono text-[0.92em]"
      >{segment}</code
    >
  {:else}
    {segment}
  {/if}
{/each}
