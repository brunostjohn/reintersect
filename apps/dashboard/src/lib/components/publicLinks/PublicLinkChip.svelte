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

  interface Props {
    kind: "post" | "decision";
    size: MetaChipSize;
    onOpen?: () => void;
  }

  const { kind, size, onOpen }: Props = $props();

  const chipClass = $derived(cn(QUALIFIER_CHIP_CLASS, META_CHIP_SIZE_CLASS[size]));
  const hint = $derived(
    kind === "post" ? m.public_links_chip_hint_post() : m.public_links_chip_hint_decision(),
  );
</script>

{#snippet content()}
  <Globe class={META_CHIP_ICON_CLASS} aria-hidden="true" />
  <span class={META_CHIP_LABEL_CLASS}>{m.public_links_chip()}</span>
{/snippet}

{#if onOpen}
  <Tooltip.Root delayDuration={800}>
    <Tooltip.Trigger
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
  <span class={chipClass} title={hint}> {@render content()} </span>
{/if}
