<script lang="ts">
  import type { Snippet } from "svelte";
  import ReintersectWordmark from "@reintersect/ui/components/ReintersectWordmark";
  import { cn } from "@reintersect/ui/utils";
  import { RECAP_ATTRIBUTION_URL } from "./recapAttribution";

  interface Props {
    column?: boolean;
    children: Snippet<[HTMLElement | null]>;
  }

  const { column = false, children }: Props = $props();

  let page = $state<HTMLElement | null>(null);
</script>

<div
  bind:this={page}
  class="flex h-full min-h-0 w-full flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain bg-background text-foreground"
>
  <header class={cn("mx-auto w-full px-4 pt-5 sm:px-6 lg:px-8", !column && "max-w-screen-xl")}>
    <div class={cn(column && "mx-auto max-w-[46rem]")}>
      <a
        href={RECAP_ATTRIBUTION_URL}
        class="inline-flex rounded-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ReintersectWordmark class="h-6 w-auto" />
      </a>
    </div>
  </header>

  <main class="flex flex-1 flex-col pb-[var(--member-pill-clearance,0px)]">
    {@render children(page)}
  </main>
</div>
