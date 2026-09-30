<script lang="ts">
  import type { MentionMemoryFact } from "#svelte/nodes/mention/memoryFacts.svelte.ts";
  import LockKeyhole from "@lucide/svelte/icons/lock-keyhole";
  import { m } from "@reintersect/copy/messages";
  import { useIsPhone } from "@reintersect/ui";
  import MentionMemoryFacts from "./MentionMemoryFacts.svelte";

  interface Props {
    name: string;
    emoji?: string | null;
    description?: string | null;
    hasAccess: boolean;
    href?: string;
    memoryFacts?: readonly MentionMemoryFact[];
    memoryFactsLoading?: boolean;
    memoryFactsError?: boolean;
    memoryFactsNoun?: string;
    memoryFactsShown?: (factCount: number) => void;
  }

  const {
    name,
    emoji,
    description,
    hasAccess,
    href,
    memoryFacts,
    memoryFactsLoading,
    memoryFactsError,
    memoryFactsNoun,
    memoryFactsShown,
  }: Props = $props();

  const isPhone = useIsPhone();
</script>

{#if hasAccess}
  {#if isPhone.current}
    <div class="select-none px-3 pb-3">
      <div class="flex flex-col gap-2.5 px-1 py-3">
        <div class="flex items-center gap-2.5">
          <div
            class="flex size-8 shrink-0 select-none items-center justify-center rounded-lg bg-muted text-base leading-none"
          >
            {emoji ?? "#"}
          </div>
          <p class="min-w-0 truncate text-sm font-medium text-foreground">{name}</p>
        </div>
        {#if description}
          <p class="text-[13px] leading-[1.5] text-muted-foreground">{description}</p>
        {/if}
      </div>

      {#if href}
        <a
          {href}
          class="mt-2 flex min-h-11 w-full items-center justify-center rounded-lg bg-brand-600 px-4 text-sm font-medium text-white no-underline transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
        >
          {m.mentions_circle_card_open()}
        </a>
      {/if}

      {@render memoryFactsBlock("-mx-3 mt-3 px-4 pt-3")}
    </div>
  {:else}
    <div class="select-none p-1.5">
      <a
        {href}
        class="flex flex-col gap-2.5 rounded-[9px] px-2.5 py-2 no-underline transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
      >
        <div class="flex items-center gap-2.5">
          <div
            class="flex size-8 shrink-0 select-none items-center justify-center rounded-lg bg-muted text-base leading-none"
          >
            {emoji ?? "#"}
          </div>
          <p class="min-w-0 truncate text-sm font-medium text-foreground">{name}</p>
        </div>
        {#if description}
          <p class="text-[13px] leading-[1.5] text-muted-foreground">{description}</p>
        {/if}
      </a>

      {@render memoryFactsBlock("-mx-1.5 mt-1 px-4 pb-1 pt-2")}
    </div>
  {/if}
{:else}
  <div class="flex min-w-0 select-none items-center gap-2.5 px-4 py-3.5">
    <div
      class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground/60"
    >
      <LockKeyhole class="size-3.5" aria-hidden="true" />
    </div>
    <div class="min-w-0">
      <p class="truncate text-sm font-medium text-foreground/70">{name}</p>
      <p class="mt-0.5 text-xs text-muted-foreground/70">
        {m.mentions_unavailable_description()}
      </p>
    </div>
  </div>
{/if}

{#snippet memoryFactsBlock(className: string)}
  <MentionMemoryFacts
    noun={memoryFactsNoun}
    facts={memoryFacts}
    loading={memoryFactsLoading}
    error={memoryFactsError}
    onShown={memoryFactsShown}
    class={className}
  />
{/snippet}
