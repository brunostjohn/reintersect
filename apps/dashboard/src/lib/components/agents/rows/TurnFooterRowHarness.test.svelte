<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import TurnFooterRow from "./TurnFooterRow.svelte";

  type Props = ComponentProps<typeof TurnFooterRow>;

  const props: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <TurnFooterRow {...props} />
  </Tooltip.Provider>
</QueryClientProvider>
