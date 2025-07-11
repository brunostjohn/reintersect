<script lang="ts">
  interface Props {
    error: unknown;
    reset: () => void;
  }

  const { error, reset }: Props = $props();
</script>

<!-- <div>
  <h1>Error</h1>
  <button onclick={reset}>Try again</button>
  <p>{error.message}</p>
  <pre>{JSON.stringify(error, null, 2)}</pre>
  <p>{error}</p>
</div> -->
