<script lang="ts">
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { BLOCK_UI_FOCUS_RING_CLASS } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    onReopen?: () => void;
  }

  const { onReopen }: Props = $props();
</script>

<div
  class="notiptap -mt-1.5 mb-3 flex min-h-6 min-w-0 items-center gap-1.5 px-4 text-[12.5px] leading-5 text-muted-foreground"
  data-integration-block-lock
>
  <Lock class="size-3.5 shrink-0" aria-hidden="true" />
  <span>{m.common_labels_state_closed()}</span>
  {#if onReopen}
    <span aria-hidden="true">·</span>
    <button
      type="button"
      class={[
        "-mx-1 inline-flex h-6 items-center rounded-md px-1 font-medium text-foreground/80 transition-colors hover:text-foreground [@media(pointer:coarse)]:h-9",
        BLOCK_UI_FOCUS_RING_CLASS,
      ]}
      onclick={onReopen}
    >
      {m.integration_blocks_reopen()}
    </button>
  {/if}
</div>
