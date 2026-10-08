<script lang="ts">
  import type { Snippet } from "svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const client = new QueryClient();

  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  setStoryZero(
    () => ({ current: undefined, details: COMPLETE }),
    async () => undefined,
  );
</script>

<QueryClientProvider {client}>{@render children()}</QueryClientProvider>
