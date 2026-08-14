<script lang="ts">
  import ScrollHoverProbe from "./ScrollHoverProbe.test.svelte";
  import { ScrollCalm } from "./scrollCalm.svelte";
  import { provideScrollHover } from "./scrollHover.svelte";

  interface Props {
    loaded: boolean;
  }

  const { loaded }: Props = $props();

  let scrollElement = $state<HTMLElement | null>(null);
  const scrollHover = provideScrollHover(() => scrollElement);

  new ScrollCalm({
    getElement: () => scrollElement,
    onScrollCancel: scrollHover.cancel,
    onScrollEnd: scrollHover.reconcile,
    onScrollStart: scrollHover.invalidate,
  });

  $effect(() => {
    void loaded;
    scrollHover.refresh();
  });
</script>

<div bind:this={scrollElement}>
  <div data-vrow-index="0" data-vrow-key="hover-row">
    {#if loaded}
      <ScrollHoverProbe />
    {:else}
      <div data-testid="hover-placeholder"></div>
    {/if}
  </div>
</div>
