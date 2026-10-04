<script lang="ts">
  import type { Snippet } from "svelte";
  import type { OnboardingStepSlug } from "./steps";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import { m } from "@reintersect/copy/messages";
  import { cn, Skeleton } from "@reintersect/ui";
  import { Option } from "effect";
  import { watch } from "runed";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import LogoOnly from "$lib/components/LogoOnly.svelte";
  import OnboardingProgress from "./OnboardingProgress.svelte";
  import { onboardingStepVisual } from "./stepVisuals";
  import { useOnboardingFlow } from "./useOnboardingFlow.svelte";

  interface BackControl {
    readonly available: boolean;
    readonly go: () => void;
  }

  interface Props {
    title?: string;
    description?: string;
    class?: string;
    showProgress?: boolean;
    finalNextLabel?: string;
    finalStep?: OnboardingStepSlug;
    back?: BackControl;
    children: Snippet;
    canvas?: Snippet;
  }

  const {
    title,
    description,
    class: className,
    showProgress = true,
    finalNextLabel,
    finalStep,
    back,
    children,
    canvas,
  }: Props = $props();

  const flow = useOnboardingFlow();
  const canGoBack = $derived(back?.available ?? flow.canGoBack);
  const currentSlug = $derived(Option.getOrUndefined(flow.current)?.slug);
  const StepIcon = $derived(
    currentSlug ? onboardingStepVisual(currentSlug, page.url.pathname) : undefined,
  );

  watch(
    () => currentSlug,
    () => flow.viewed(),
  );

  $effect(() => {
    Option.match(flow.redirectTarget, {
      onNone: () => undefined,
      onSome: (target) => void goto(target, { replaceState: true }),
    });
  });
</script>

<div class="flex min-h-full w-full shrink-0 flex-col px-4 py-6 sm:py-12">
  <div class={cn("mx-auto flex w-full max-w-md flex-col", className)}>
    <div class="grid h-8 grid-cols-[1fr_auto_1fr] items-center gap-3">
      <div class="flex justify-start">
        {#if canGoBack}
          <button
            type="button"
            class="-ml-2 inline-flex h-8 items-center gap-1 rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onclick={() => (back ? back.go() : flow.back())}
          >
            <ArrowLeft class="size-3.5" aria-hidden="true" />
            {m.common_actions_back()}
          </button>
        {/if}
      </div>
      <LogoOnly class="h-5 w-auto" aria-hidden="true" />
      <div class="flex justify-end">
        {#if flow.canFinishLater}
          <button
            type="button"
            class="-mr-2 inline-flex h-8 shrink-0 items-center rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
            disabled={flow.awaitingRole}
            onclick={() => flow.finishLater()}
          >
            {m.onboarding_shell_finish_later()}
          </button>
        {/if}
      </div>
    </div>

    {#if showProgress}
      <div class="mt-6">
        {#if flow.awaitingRole}
          <div class="flex flex-col gap-2" aria-hidden="true">
            <Skeleton class="h-1 w-full rounded-full" />
            <Skeleton class="h-4 w-24" />
          </div>
        {:else}
          {#key flow.flow}
            <OnboardingProgress {finalNextLabel} {finalStep} />
          {/key}
        {/if}
      </div>
    {/if}

    {#if title}
      <div class="mt-10 flex flex-col gap-2">
        <div class="flex items-center gap-3">
          {#if StepIcon}
            <span
              class="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground"
              aria-hidden="true"
            >
              <StepIcon class="size-4" />
            </span>
          {/if}
          <h1 class="text-balance text-2xl font-semibold leading-tight tracking-[-0.02em]">
            {title}
          </h1>
        </div>
        {#if description}
          <p class="text-pretty text-sm leading-relaxed text-muted-foreground">{description}</p>
        {/if}
      </div>
    {/if}

    <div class={cn(title ? "mt-8" : "mt-10")}>
      {@render children()}
    </div>
  </div>

  {@render canvas?.()}
</div>
