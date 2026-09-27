<script lang="ts">
  import { Option } from "effect";
  import { cn } from "#lib/utils.js";
  import { fileTypeIcon } from "./fileTypeIcon.ts";
  import { TONE_COLORS } from "./tones.ts";

  interface Props {
    fileName: string;
    mimeType?: string;
    class?: string;
  }

  const { fileName, mimeType, class: className }: Props = $props();

  const info = $derived(fileTypeIcon({ fileName, mimeType }));
  const label = $derived(Option.getOrUndefined(info.label));
  const tone = $derived(TONE_COLORS[info.tone]);
</script>

{#if label}
  <span
    class={cn("file-type-tag shrink-0 whitespace-nowrap", className)}
    style:--file-type-tone-light={tone.light}
    style:--file-type-tone-dark={tone.dark}
    data-category={info.category}
    >{label}</span
  >
{/if}

<style>
  .file-type-tag {
    --file-type-tone: var(--file-type-tone-light);
    display: inline-block;
    padding: 1px 5px;
    border-radius: 5px;
    background: color-mix(in srgb, var(--file-type-tone) 15%, transparent);
    color: var(--file-type-tone);
    font-size: 10px;
    font-weight: 700;
    line-height: 1.4;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  :global(.dark) .file-type-tag {
    --file-type-tone: var(--file-type-tone-dark);
  }
</style>
