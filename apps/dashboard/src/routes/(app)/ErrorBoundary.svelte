<script lang="ts">
  import { dev } from "$app/environment";

  interface Props {
    error: unknown;
    reset: () => void;
  }

  const { error, reset }: Props = $props();
</script>

<div>
  <h1>Error</h1>
  <button onclick={reset}>Try again</button>
  <p>{error instanceof Error ? error.message : "Unknown error"}</p>
  {#if dev}
    <pre>{JSON.stringify(error, null, 2)}</pre>
  {/if}
  <p>{error}</p>
</div>
