<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { useTitleOverride } from "$lib/hooks";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const titleStore = useTitleOverride();
</script>

<svelte:head>
  <title>{titleStore.title ?? m.calls_page_title()}</title>
</svelte:head>

<div class="dark flex h-dvh min-h-0 w-full flex-col overflow-hidden bg-background text-foreground">
  {@render children()}
</div>
