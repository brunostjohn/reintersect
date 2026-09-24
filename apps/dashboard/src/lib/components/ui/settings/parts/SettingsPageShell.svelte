<script lang="ts">
  import type { Snippet } from "svelte";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";

  interface Props {
    title: string;
    description?: string;
    back?: { href: string; label: string };
    heading?: Snippet;
    children: Snippet;
  }

  const { title, description, back, heading, children }: Props = $props();
</script>

<section class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11">
  {#if back}
    <a
      href={back.href}
      onclick={(event) => navigateWithinSettings(event, back.href)}
      class="mb-6 hidden items-center gap-1.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground lg:inline-flex"
    >
      <ArrowLeft class="size-3.5" />
      {back.label}
    </a>
  {/if}

  <header class="mb-8">
    {#if heading}
      {@render heading()}
    {:else}
      <h1 class="truncate text-xl font-semibold tracking-[-0.02em]">{title}</h1>
      {#if description}
        <p class="mt-1 text-[13px] text-muted-foreground sm:text-[13.5px]">{description}</p>
      {/if}
    {/if}
  </header>

  {@render children()}
</section>
