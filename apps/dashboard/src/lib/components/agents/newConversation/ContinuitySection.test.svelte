<script lang="ts">
  import type { ContinuityRow } from "./engine";

  interface Props {
    rows: ReadonlyArray<ContinuityRow>;
  }

  const { rows }: Props = $props();
</script>

{#each rows as row (row.conversationId)}
  <p>{row.title}</p>
{/each}
