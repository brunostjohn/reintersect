<script lang="ts">
  import "@fontsource-variable/geist/wght.css";
  import "@fontsource-variable/geist/wght-italic.css";
  import "@fontsource-variable/geist-mono/wght.css";
  import "@fontsource-variable/geist-mono/wght-italic.css";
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
