<script lang="ts">
  import { useTapReveal } from "./tapReveal.svelte";

  interface Props {
    enabled?: boolean;
  }

  const { enabled = true }: Props = $props();

  let row = $state<HTMLElement | null>(null);
  const tap = useTapReveal(
    () => row,
    () => enabled,
  );

  const swallowTouchPress = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") event.stopImmediatePropagation();
  };
</script>

<div bind:this={row} data-testid="row" data-pinned={tap.pinned ? "" : undefined}>
  <div onpointerdowncapture={swallowTouchPress}>
    <p data-testid="body">Can we ship pricing on Friday?</p>
    <button type="button">Open image</button>
  </div>
  <div data-chat-actions="">
    <button type="button">Reply</button>
  </div>
</div>

<p data-testid="outside">Another message</p>
