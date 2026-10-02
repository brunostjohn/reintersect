<script lang="ts">
  import type { Snippet } from "svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";

  interface Props {
    title: string;
    note: string;
    children: Snippet;
  }

  const { title, note, children }: Props = $props();

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });

  setIsPhoneContext();
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
      <div class="mx-auto max-w-2xl">
        <h1 class="text-foreground text-base font-medium">{title}</h1>
        <p class="text-muted-foreground mt-1 mb-4 text-xs leading-5">{note}</p>
        <div class="border-border/70 bg-background rounded-lg border px-4 py-3">
          {@render children()}
        </div>
      </div>
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
