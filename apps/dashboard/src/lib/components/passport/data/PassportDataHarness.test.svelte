<script lang="ts">
  import type { QueryClient } from "@tanstack/svelte-query";
  import { setQueryClientContext } from "@tanstack/svelte-query";

  interface Props {
    queryClient: QueryClient;
    setup: () => void;
  }

  const { queryClient, setup }: Props = $props();

  // svelte-ignore state_referenced_locally
  setQueryClientContext(queryClient);
  // svelte-ignore state_referenced_locally
  setup();
</script>
