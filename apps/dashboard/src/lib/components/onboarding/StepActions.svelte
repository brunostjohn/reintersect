<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { useOnboardingFlow } from "./useOnboardingFlow.svelte";

  interface Props {
    showPrimary?: boolean;
    primaryLabel?: string;
    onPrimary?: () => void;
    primaryType?: "button" | "submit";
    form?: string;
    primaryDisabled?: boolean;
    primaryLoading?: boolean;
    skippable?: boolean;
    skipLabel?: string;
    onSkip?: () => void;
    hint?: string;
  }

  const {
    showPrimary = true,
    primaryLabel = m.common_actions_continue(),
    onPrimary,
    primaryType = "button",
    form,
    primaryDisabled = false,
    primaryLoading = false,
    skippable = false,
    skipLabel = m.onboarding_step_skip(),
    onSkip,
    hint,
  }: Props = $props();

  const flow = useOnboardingFlow();
  const waiting = $derived(!flow.canAdvance);
</script>

{#if showPrimary || skippable || hint}
  <div class={cn("flex flex-col items-center gap-3", showPrimary ? "mt-8" : "mt-4")}>
    {#if showPrimary}
      <Button
        type={primaryType}
        {form}
        class="w-full bg-brand-600 text-white transition-colors hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80"
        disabled={primaryDisabled || primaryLoading || waiting}
        onclick={onPrimary}
      >
        {#if primaryLoading}
          <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
        {/if}
        {primaryLabel}
      </Button>
    {/if}

    {#if skippable}
      <button
        type="button"
        class="rounded-md px-2 py-1 text-[13px] text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
        disabled={waiting}
        onclick={onSkip}
      >
        {skipLabel}
      </button>
    {/if}

    {#if hint}
      <p class="text-pretty text-center text-xs text-muted-foreground">{hint}</p>
    {/if}
  </div>
{/if}
