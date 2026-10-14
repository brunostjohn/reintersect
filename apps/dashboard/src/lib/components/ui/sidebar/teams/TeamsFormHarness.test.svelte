<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy } from "svelte";
  import TeamsForm from "./TeamsForm.svelte";

  interface Props {
    formProps?: ComponentProps<typeof TeamsForm>;
  }

  const { formProps = {} }: Props = $props();

  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });

  onDestroy(() => client.clear());
</script>

<QueryClientProvider {client}>
  <TeamsForm {...formProps} />
</QueryClientProvider>
