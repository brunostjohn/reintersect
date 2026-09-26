<script lang="ts">
  import { useReferenceHover } from "./useReferenceHover.svelte.ts";

  const hover = useReferenceHover();
</script>

<button
  type="button"
  data-testid="trigger"
  bind:this={hover.trigger}
  aria-expanded={hover.open}
  onpointerenter={hover.pointerEnter}
  onpointerleave={hover.pointerLeave}
  onfocus={hover.focus}
  onblur={hover.blur}
  onkeydown={hover.keydown}
>
  Trigger
</button>
{#if hover.open}
  <div
    data-testid="card"
    bind:this={hover.card}
    role="dialog"
    tabindex="-1"
    onfocusin={hover.focus}
    onfocusout={hover.blur}
    onkeydown={hover.keydown}
  >
    <button type="button" data-testid="inside">Inside</button>
  </div>
{/if}
