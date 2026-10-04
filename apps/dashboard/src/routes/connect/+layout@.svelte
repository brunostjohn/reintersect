<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import LogoWithText from "$lib/components/LogoWithText.svelte";
  import { useTitleOverride } from "$lib/hooks";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const titleStore = useTitleOverride();
</script>

<svelte:head>
  <title>{titleStore.title ?? m.connect_join_page_title_generic()}</title>
</svelte:head>

<div class="h-full overflow-y-auto bg-background text-foreground [scrollbar-gutter:stable]">
  <div class="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 pb-12 pt-5 sm:px-6 sm:pt-8">
    <header class="flex h-8 items-center">
      <LogoWithText class="h-[18px] w-auto" />
    </header>
    <main class="flex flex-1 flex-col pt-6 sm:pt-8">
      {@render children()}
    </main>
  </div>
</div>
