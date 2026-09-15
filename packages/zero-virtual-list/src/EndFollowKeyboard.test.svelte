<script lang="ts">
  import { ScrollWriteLedger } from "@reintersect/virtual-svelte";
  import { EndFollow } from "./endFollow.svelte";

  let open = $state(false);
  let scroller = $state<HTMLDivElement>();
  let list = $state<HTMLDivElement>();
  const ledger = new ScrollWriteLedger();

  new EndFollow({
    getScrollElement: () => scroller ?? null,
    getListElement: () => list ?? null,
    ledger: () => ledger,
    enabled: () => true,
    motion: () => "instant",
  });

  const toggle = () => {
    open = !open;
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;

    event.preventDefault();
    toggle();
  };
</script>

<div bind:this={scroller}>
  <div bind:this={list}>
    <button type="button" aria-expanded={open} onclick={toggle} onkeydown={handleKeydown}>
      Toggle details
    </button>
  </div>
</div>
