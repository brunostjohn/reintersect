<script lang="ts">
  import type { QueryClient } from "@tanstack/svelte-query";
  import type { ViewerSurface } from "./viewerCallWire";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import WorkspaceBanner from "./WorkspaceBanner.svelte";

  interface Props {
    client: QueryClient;
    surface: ViewerSurface;
    token: string;
  }

  const { client, surface, token }: Props = $props();
</script>

<QueryClientProvider {client}> <WorkspaceBanner {surface} {token} /> </QueryClientProvider>
