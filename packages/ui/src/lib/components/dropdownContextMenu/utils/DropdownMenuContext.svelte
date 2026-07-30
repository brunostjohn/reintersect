<script lang="ts">
  import type { Snippet } from "svelte";
  import { setContext } from "svelte";
  import { dropdownMenuContextKey } from "#lib/components/dropdownContextMenu/utils/contextKeys.js";

  interface Props {
    children?: Snippet;
  }

  setContext(dropdownMenuContextKey, true);

  const { children }: Props = $props();
</script>

{@render children?.()}
