<script lang="ts">
  import HistoryScrollStateTeardownRoute from "./HistoryScrollStateTeardownRoute.test.svelte";

  interface Props {
    mounted: { current: boolean };
    onerror: (error: unknown) => void;
  }

  const { mounted, onerror }: Props = $props();
</script>

<svelte:boundary {onerror}>
  {#if mounted.current}
    <HistoryScrollStateTeardownRoute />
  {/if}
</svelte:boundary>
