<script lang="ts">
  import Globe from "@lucide/svelte/icons/globe";
  import {
    META_CHIP_ICON_CLASS,
    META_CHIP_LABEL_CLASS,
    META_CHIP_SIZE_CLASS,
    type MetaChipSize,
    QUALIFIER_CHIP_CLASS,
  } from "@reintersect/connect-svelte/metaChip";
  import { m } from "@reintersect/copy/messages";
  import { cn, Tooltip } from "@reintersect/ui";

  type ChipKind = "post" | "decision" | "message" | "outcome";

  interface Props {
    kind: ChipKind;
    size: MetaChipSize;
    onOpen?: () => void;
  }

  const HINTS = {
    post: () => m.public_links_chip_hint_post(),
    decision: () => m.public_links_chip_hint_decision(),
    message: () => m.public_links_chip_hint_message(),
    outcome: () => m.public_links_chip_hint_outcome(),
  } satisfies Record<ChipKind, () => string>;

  const { kind, size, onOpen }: Props = $props();

  const chipClass = $derived(cn(QUALIFIER_CHIP_CLASS, META_CHIP_SIZE_CLASS[size]));
  const hint = $derived(HINTS[kind]());
</script>

{#snippet content()}
  <Globe class={META_CHIP_ICON_CLASS} aria-hidden="true" />
  <span class={META_CHIP_LABEL_CLASS}>{m.public_links_chip()}</span>
{/snippet}

{#if onOpen}
  <Tooltip.Root delayDuration={800}>
    <Tooltip.Trigger
      data-testid="public-link-chip"
      class={cn(
        chipClass,
        "relative transition-colors after:absolute after:-inset-2 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      )}
      aria-label={m.public_links_chip_manage()}
      onclick={onOpen}
    >
      {@render content()}
    </Tooltip.Trigger>
    <Tooltip.Content>{m.public_links_chip_manage()}</Tooltip.Content>
  </Tooltip.Root>
{:else}
  <span class={chipClass} title={hint} data-testid="public-link-chip"> {@render content()} </span>
{/if}
