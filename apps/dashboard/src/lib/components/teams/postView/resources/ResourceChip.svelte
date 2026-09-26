<script module lang="ts">
  const FOCUS_CLASS =
    "border border-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const DETAILS_CLASS =
    "w-[296px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75";
</script>

<script lang="ts">
  import type { ResourceChipState } from "./resourceChip";
  import { m } from "@reintersect/copy/messages";
  import { singleLineText } from "@reintersect/effect/schema";
  import { REFERENCE_TAG_CLASS } from "@reintersect/tiptap-svelte";
  import { cn, Drawer, HoverCard, useIsPhone } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";
  import { RESOURCE_CHIPS, resourceChipDetail } from "./resourceChip";

  interface Props {
    chipState: ResourceChipState;
    testId: string;
    reason?: string | null;
    savedTitle?: string | null;
  }

  const { chipState, testId, reason = null, savedTitle = null }: Props = $props();

  const isPhone = useIsPhone();

  let open = $state(false);

  const chip = $derived(RESOURCE_CHIPS[chipState]);
  const ChipIcon = $derived(chip.icon);
  const detail = $derived(resourceChipDetail(chipState, reason));
  const savedLabel = $derived(savedTitle === null ? null : singleLineText(savedTitle));
</script>

{#snippet trigger(triggerProps: Record<string, unknown>)}
  <button
    {...triggerProps}
    {...testIdProps(testId)}
    type="button"
    class={cn(REFERENCE_TAG_CLASS, FOCUS_CLASS, chip.tone)}
    aria-label="{chip.label}: {detail}"
  >
    <ChipIcon class="size-3" aria-hidden="true" />
    {chip.label}
  </button>
{/snippet}

{#snippet details()}
  <div class="flex flex-col gap-1 px-3 py-2">
    <p class="text-[13px] leading-5 text-foreground">{chip.detail}</p>
    {#if reason}
      <p class="text-[13px] leading-5 text-muted-foreground">{reason}</p>
    {/if}
    {#if savedLabel}
      <p class="text-[13px] leading-5 text-muted-foreground">
        {m.circles_resource_saved_as({ label: savedLabel })}
      </p>
    {/if}
  </div>
{/snippet}

{#if isPhone.current}
  <Drawer.Root bind:open fixed repositionInputs={false}>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content class="max-h-[60dvh] overflow-clip">
      <Drawer.Title class="sr-only">{chip.label}</Drawer.Title>
      <div class="pb-6 pt-2">{@render details()}</div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <HoverCard.Root bind:open openDelay={700} closeDelay={120}>
    <HoverCard.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </HoverCard.Trigger>
    <HoverCard.Content
      class={DETAILS_CLASS}
      align="end"
      sideOffset={6}
      role="dialog"
      aria-label={chip.label}
    >
      {@render details()}
    </HoverCard.Content>
  </HoverCard.Root>
{/if}
