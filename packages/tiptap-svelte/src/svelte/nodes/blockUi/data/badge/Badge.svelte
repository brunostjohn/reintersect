<script lang="ts">
  import type { BadgeAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
  import { badgeChipGlyph, toneSpoken } from "@reintersect/tiptap/isomorphic/blockUiView";
  import BlockUiChip from "#svelte/nodes/blockUi/primitives/BlockUiChip.svelte";

  interface Props {
    attrs: BadgeAttrs;
  }

  const { attrs }: Props = $props();

  const tone = $derived(attrs.swatch === undefined ? (attrs.tone ?? "neutral") : "neutral");
  const glyph = $derived(badgeChipGlyph(attrs));
  const spoken = $derived(toneSpoken({ label: attrs.label, role: tone }));
</script>

<BlockUiChip {tone} label={attrs.label} {glyph} {spoken} dataType="uiBadge" />
