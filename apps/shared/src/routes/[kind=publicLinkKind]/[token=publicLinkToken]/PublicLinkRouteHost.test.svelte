<script lang="ts">
  import type { PageProps } from "./$types";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import Page from "./+page.svelte";

  interface Props {
    data: Omit<PageProps["data"], "queryClient">;
    params: PageProps["params"];
  }

  const { data, params }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
</script>

<QueryClientProvider client={queryClient}>
  <Page data={{ ...data, queryClient }} {params} form={undefined} />
</QueryClientProvider>
