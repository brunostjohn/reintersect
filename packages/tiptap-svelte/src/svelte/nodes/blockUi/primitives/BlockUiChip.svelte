<script lang="ts">
  import type { ChipGlyph, ToneRole } from "@reintersect/tiptap/isomorphic/blockUiView";
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";
  import { useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import Icon from "#svelte/nodes/blockUi/text/icon/Icon.svelte";
  import BlockUiGlyph from "./BlockUiGlyph.svelte";
  import BlockUiLabel from "./BlockUiLabel.svelte";
  import { provideLabelControl, useLabelControl } from "./labelControl.ts";
  import RevealTooltip from "./RevealTooltip.svelte";
  import { NEUTRAL_CHIP_TEXT_CLASS, TONE_CLASSES } from "./tones.ts";
  import { BLOCK_UI_FOCUS_RING_CLASS, BLOCK_UI_TYPE } from "./visual.ts";

  interface Props {
    tone: ToneRole;
    label: string;
    glyph: ChipGlyph;
    spoken?: string;
    leading?: Snippet;
    href?: string;
    external?: boolean;
    dataType: string;
  }

  const { tone, label, glyph, spoken, leading, href, external = false, dataType }: Props = $props();

  const parentControl = useLabelControl();
  const live = useBlockUiLive();

  let clamped = $state(false);
  const revealed = $derived(clamped && live.current);

  const voiced = $derived(spoken !== undefined && spoken !== label);
  const opensNewTab = $derived(href !== undefined && external);

  provideLabelControl({
    unclamped: parentControl?.unclamped,
    onClamp: (value) => {
      clamped = value;
    },
  });
</script>

{#snippet chip(props: Record<string | symbol, unknown>)}
  <svelte:element
    this={href === undefined ? "span" : "a"}
    {...props}
    {href}
    target={opensNewTab ? "_blank" : undefined}
    rel={opensNewTab ? "noopener noreferrer" : undefined}
    dir="auto"
    class={cn(
      "notiptap inline-flex min-h-5 min-w-[min(100%,6ch)] max-w-full items-center gap-1 rounded-[10px] px-2 py-0.5 align-middle no-underline",
      "has-[>[data-chip-avatar]:first-child]:ps-0.5 has-[>[data-chip-swatch]:first-child]:ps-1.5 [[data-block-atom]+&]:ms-1",
      BLOCK_UI_TYPE.caption,
      TONE_CLASSES[tone].soft,
      tone === "neutral" ? NEUTRAL_CHIP_TEXT_CLASS : TONE_CLASSES[tone].ink,
      href !== undefined &&
        "relative transition-colors after:absolute after:inset-x-0 after:-inset-y-0.5 after:content-[''] hover:bg-foreground/10",
      (href !== undefined || revealed) && BLOCK_UI_FOCUS_RING_CLASS,
      revealed && "[-webkit-touch-callout:none] [@media(pointer:coarse)]:select-none",
    )}
    data-type={dataType}
    data-tone={tone}
    data-clamped={revealed ? "" : undefined}
    data-block-atom
  >
    {#if leading}
      {@render leading()}
    {:else if glyph.kind === "tone"}
      <BlockUiGlyph name={glyph.glyph} class={cn("size-3", TONE_CLASSES[tone].ink)} />
    {:else if glyph.kind === "icon"}
      <Icon name={glyph.name} class="size-3" />
    {:else if glyph.kind === "swatch"}
      <span
        class="size-2 shrink-0 rounded-full ring-1 ring-inset ring-foreground/15"
        style:background-color={glyph.color}
        aria-hidden="true"
        data-chip-swatch
      ></span>
    {/if}
    <BlockUiLabel labelRole="chip" text={label} class="min-w-0">
      {#if voiced}
        <span aria-hidden="true">{label}</span><span class="sr-only">{spoken}</span>
      {:else}
        {label}
      {/if}
    </BlockUiLabel>
  </svelte:element>
{/snippet}

{#if revealed}
  <RevealTooltip text={label} trigger={chip} />
{:else}
  {@render chip({})}
{/if}
