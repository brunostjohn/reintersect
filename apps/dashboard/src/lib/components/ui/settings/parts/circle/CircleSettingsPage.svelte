<script lang="ts">
  import type { Snippet } from "svelte";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import { queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    slug: string;
    title: string;
    description: string;
    children: Snippet;
  }

  const { slug, title, description, children }: Props = $props();

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));

  const returnToOverview = () => {
    void goto(`/settings/circle/${slug}`, { state: { ...page.state } });
  };
</script>

{#if circleQuery.current}
  <div class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-4 sm:px-10 lg:pt-11">
    <button
      type="button"
      aria-label="Back to circle settings"
      onclick={returnToOverview}
      class="mb-6 hidden h-8 max-w-full items-center gap-1.5 rounded-md text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:flex"
    >
      <ChevronLeft class="size-3.5 shrink-0" />
      <span class="text-sm leading-none" aria-hidden="true">{circleQuery.current.emoji}</span>
      <span class="truncate">{circleQuery.current.name}</span>
    </button>

    <div>
      <header class="mb-6 min-w-0">
        <h1 class="text-xl font-semibold tracking-[-0.02em]">{title}</h1>
        <p class="mt-1.5 text-[13px] text-muted-foreground sm:text-[13.5px]">{description}</p>
      </header>
      {@render children()}
    </div>
  </div>
{/if}
