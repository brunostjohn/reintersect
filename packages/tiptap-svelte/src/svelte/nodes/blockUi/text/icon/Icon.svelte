<script lang="ts">
  import type { IconName, Tone } from "@reintersect/tiptap/isomorphic/blockUi";
  import { toneSpoken } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import AppMark from "#svelte/nodes/blockUi/frame/appMark/AppMark.svelte";
  import { useBlockUiFrame } from "#svelte/nodes/blockUi/frame/host.ts";
  import { useGlyphOnly } from "#svelte/nodes/blockUi/primitives/glyphOnly.ts";
  import { TONE_CLASSES } from "#svelte/nodes/blockUi/primitives/tones.ts";
  import { LUCIDE_ICONS } from "./lucideIcons.ts";

  interface Props {
    name: IconName;
    label?: string;
    tone?: Tone;
    class?: string;
  }

  const { name, label, tone, class: className }: Props = $props();

  const frame = useBlockUiFrame();
  const glyphOnly = useGlyphOnly();

  const spoken = $derived(
    label === undefined ? undefined : toneSpoken({ label, role: tone ?? "neutral" }),
  );
  const sizing = $derived(
    cn(
      "inline-block shrink-0",
      glyphOnly ? "size-4" : "size-[1.1em] align-[-0.2em]",
      tone !== undefined && TONE_CLASSES[tone].ink,
      className,
    ),
  );
</script>

{#if name === "app"}
  <AppMark
    src={frame.attribution?.iconUrl}
    srcset={frame.attribution?.iconSrcset}
    size="inline"
    label={spoken}
    class={sizing}
  />
{:else}
  {@const Glyph = LUCIDE_ICONS[name]}
  {#if spoken}
    <Glyph data-type="uiIcon" class={sizing} role="img" aria-label={spoken} />
  {:else}
    <Glyph data-type="uiIcon" class={sizing} aria-hidden="true" />
  {/if}
{/if}
