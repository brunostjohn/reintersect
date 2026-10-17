<script lang="ts">
  import type { Snippet } from "svelte";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import { cn } from "@reintersect/ui/utils";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";

  interface Props {
    title?: string;
    description?: string;
    back?: { href: string; label: string };
    heading?: Snippet;
    actions?: Snippet;
    wide?: boolean;
    children: Snippet;
  }

  const { title, description, back, heading, actions, wide = false, children }: Props = $props();
</script>

<section
  class={cn(
    "@container/settings mx-auto w-full min-w-0 px-4 pb-12 pt-6 sm:px-10 lg:pt-11",
    wide ? "max-w-screen-lg" : "max-w-[704px]",
  )}
>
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

  {#if heading || title || description || actions}
    <header
      class="mb-6 flex flex-col gap-4 @sm/settings:flex-row @sm/settings:items-center @sm/settings:justify-between"
    >
      <div class={heading ? "min-w-0 flex-1" : "min-w-0"}>
        {#if heading}
          {@render heading()}
        {:else}
          {#if title}
            <h1 class="text-xl font-semibold tracking-[-0.02em]">{title}</h1>
          {/if}
          {#if description}
            <p class="mt-1.5 text-[13px] text-muted-foreground sm:text-[13.5px]">{description}</p>
          {/if}
        {/if}
      </div>
      {#if actions}
        <div class="shrink-0 self-start @sm/settings:self-auto">{@render actions()}</div>
      {/if}
    </header>
  {/if}

  {@render children()}
</section>
