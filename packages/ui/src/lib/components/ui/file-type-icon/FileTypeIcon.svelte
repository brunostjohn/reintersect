<script lang="ts">
  import { cn } from "#lib/utils.js";
  import { fileTypeIcon } from "./fileTypeIcon.ts";
  import { ICON_BY_CATEGORY } from "./icons.ts";
  import { TONE_COLORS } from "./tones.ts";

  interface Props {
    fileName: string;
    mimeType?: string;
    size?: number;
    class?: string;
  }

  const { fileName, mimeType, size = 24, class: className }: Props = $props();

  const info = $derived(fileTypeIcon({ fileName, mimeType }));
  const Icon = $derived(ICON_BY_CATEGORY[info.category]);
  const tone = $derived(TONE_COLORS[info.tone]);
</script>

<span
  class="file-type-icon"
  style:--file-type-tone-light={tone.light}
  style:--file-type-tone-dark={tone.dark}
  data-category={info.category}
>
  <Icon {size} aria-hidden="true" class={cn("shrink-0", className)} />
</span>

<style>
  .file-type-icon {
    --file-type-tone: var(--file-type-tone-light);
    display: contents;
    color: var(--file-type-tone);
  }

  :global(.dark) .file-type-icon {
    --file-type-tone: var(--file-type-tone-dark);
  }
</style>
