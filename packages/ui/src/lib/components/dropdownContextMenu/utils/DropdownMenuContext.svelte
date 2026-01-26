<script lang="ts">
  import { setContext } from "svelte";
  import { dropdownMenuContextKey } from "./contextKeys";
  import type { Snippet } from "svelte";

  interface Props {
    children?: Snippet;
  }

  setContext(dropdownMenuContextKey, true);

  const { children }: Props = $props();
</script>

{@render children?.()}
