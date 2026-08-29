<script lang="ts">
  import type { Snippet } from "svelte";
  import { setContext } from "svelte";
  import {
    contextMenuContextKey,
    dropdownMenuContextKey,
  } from "#lib/components/dropdownContextMenu/utils/contextKeys.js";

  interface Props {
    children?: Snippet;
  }

  setContext(dropdownMenuContextKey, true);
  setContext(contextMenuContextKey, false);

  const { children }: Props = $props();
</script>

{@render children?.()}
