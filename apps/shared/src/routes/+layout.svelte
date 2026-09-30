<script lang="ts">
  import "@reintersect/tailwind-config/styles.css";
  import "$lib/app.css";
  import type { Snippet } from "svelte";
  import type { LayoutData } from "./$types";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import { ModeWatcher } from "mode-watcher";

  interface Props {
    data: LayoutData;
    children: Snippet;
  }

  const { data, children }: Props = $props();
</script>

<ModeWatcher defaultMode="system" disableHeadScriptInjection />

<QueryClientProvider client={data.queryClient}> {@render children()} </QueryClientProvider>
