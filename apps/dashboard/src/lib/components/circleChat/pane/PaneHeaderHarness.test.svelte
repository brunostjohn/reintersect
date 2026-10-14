<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { untrack } from "svelte";
  import PaneHeader from "./PaneHeader.svelte";

  type Props = Omit<ComponentProps<typeof PaneHeader>, "children">;

  const props: Props = $props();

  let settled = $state(untrack(() => props.settled ?? true));

  export const settle = () => {
    settled = true;
  };
</script>

<PaneHeader {...props} {settled}>
  {#snippet children(top, bar)}
    {@render top()}
    {@render bar()}
  {/snippet}
</PaneHeader>
