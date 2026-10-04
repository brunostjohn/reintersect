<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { useOnboardingFlow } from "$lib/components/onboarding/useOnboardingFlow.svelte";

  interface Props {
    primaryLabel: string;
    onPrimary: () => void;
    primaryDisabled?: boolean;
    primaryLoading?: boolean;
    onBack: () => void;
    notes?: readonly string[];
    bulkBarOpen?: boolean;
  }

  const {
    primaryLabel,
    onPrimary,
    primaryDisabled = false,
    primaryLoading = false,
    onBack,
    notes = [],
    bulkBarOpen = false,
  }: Props = $props();

  const flow = useOnboardingFlow();

  const waiting = $derived(!flow.canAdvance);
</script>

<div
  class={cn(
    "mt-6 flex flex-col-reverse gap-3 max-lg:sticky max-lg:bottom-0 max-lg:z-20 max-lg:-mx-4 max-lg:border-t max-lg:border-border/70 max-lg:bg-background max-lg:px-4 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-lg:pt-3 lg:flex-row-reverse lg:items-center lg:justify-between lg:gap-4",
    bulkBarOpen && "max-lg:hidden",
  )}
>
  <div class="flex shrink-0 flex-row-reverse items-center gap-3 lg:gap-4">
    <Button
      class="min-w-0 flex-1 bg-brand-600 text-white transition-colors hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80 lg:min-w-52 lg:flex-none"
      disabled={primaryDisabled || primaryLoading || waiting}
      onclick={onPrimary}
    >
      {#if primaryLoading}
        <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      {/if}
      {primaryLabel}
    </Button>

    <button
      type="button"
      class="rounded-md px-2 py-1 text-[13px] text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
      disabled={waiting}
      onclick={onBack}
    >
      {m.common_actions_back()}
    </button>
  </div>

  {#if notes.length > 0}
    <div
      class="flex max-w-xl flex-col gap-1 text-pretty text-[13px] leading-5 text-muted-foreground tabular-nums"
      role="status"
    >
      {#each notes as note (note)}
        <p>{note}</p>
      {/each}
    </div>
  {/if}
</div>

{#if bulkBarOpen}
  <div
    class="h-[calc(8rem+env(safe-area-inset-bottom))] lg:hidden"
    aria-hidden="true"
    data-testid="slack-import-bulk-bar-clearance"
  ></div>
{/if}
