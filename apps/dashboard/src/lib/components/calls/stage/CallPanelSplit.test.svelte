<script lang="ts">
  import { untrack } from "svelte";
  import CallPanelSplit from "./CallPanelSplit.svelte";

  interface Props {
    initiallyOpen?: boolean;
  }

  const { initiallyOpen = false }: Props = $props();

  let open = $state(untrack(() => initiallyOpen));

  export const setOpen = (next: boolean) => {
    open = next;
  };
</script>

<CallPanelSplit bind:open>
  {#snippet stage(slack)}
    <div data-test-stage={slack}></div>
  {/snippet}

  {#snippet panel()}
    <div data-test-panel=""></div>
  {/snippet}
</CallPanelSplit>
